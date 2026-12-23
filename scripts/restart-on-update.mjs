#!/usr/bin/env node
/**
 * Detached restart watchdog for live DSH installs and updates.
 *
 * The plugin manager can spend a long time in live HMR when this bundle is
 * added, removed or replaced. Arm this watcher first, then issue the install:
 * it verifies the profile with Node's UTF-8 decoder (not Windows PowerShell
 * 5.1's default), waits until the requested version is installed and selected,
 * and then ends/relaunches the official desktop app automatically.
 */

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const selfPath = fileURLToPath(import.meta.url);
const argv = process.argv.slice(2);

function flag(name) {
  return argv.includes(name);
}

function option(name, fallback) {
  const eq = argv.find((arg) => arg.startsWith(`${name}=`));
  if (eq) return eq.slice(name.length + 1);
  const index = argv.indexOf(name);
  if (index === -1) return fallback;
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) usageError(`${name} requires a value`);
  return value;
}

function positiveInt(name, fallback) {
  const raw = option(name, String(fallback));
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 1) usageError(`${name} must be a positive number`);
  return Math.floor(value);
}

function usageError(message) {
  process.stderr.write(`[restart-on-update] ${message}\n`);
  process.exit(2);
}

function usage() {
  console.log(`Usage: node scripts/restart-on-update.mjs [options]

Watches the current DSH profile and automatically stops + relaunches the official
DeepSeek Harness desktop app after dsh-purge-safe reaches the requested version.

Options:
  --detach, --arm       Start a detached worker and return immediately (recommended for live installs)
  --profile <name>      DSH profile to watch (default: DSH_PROFILE or desktop)
  --dsh-home <path>     DSH home (default: DSH_HOME or ~/.dsh)
  --version <version>   Version expected in node_modules (default: this repository's package.json)
  --timeout <ms>        Give up if the target never lands (default: 180000)
  --poll <ms>           Poll interval (default: 250)
  --delay <ms>          Settle delay after target is ready before restart (default: 2000)
  --dry-run             Detect readiness and log, but do not stop or relaunch DSH
  --worker              Internal: detached worker mode
  --help, -h            Show this help

Automatic stop/relaunch is implemented for the official desktop app on Windows
and macOS. On Web, run scripts/install-local.* from the host's own terminal.
`);
}

if (flag("--help") || flag("-h")) {
  usage();
  process.exit(0);
}

const isWorker = flag("--worker");
const detach = flag("--detach") || flag("--arm");
const dryRun = flag("--dry-run");
const profile = option("--profile", process.env.DSH_PROFILE || "desktop");
if (!/^[A-Za-z0-9._-]+$/.test(profile) || profile === "." || profile === "..") usageError("invalid profile name");
const dshHome = path.resolve(option("--dsh-home", process.env.DSH_HOME || path.join(os.homedir(), ".dsh")));

let repoVersion = "";
try {
  const manifest = JSON.parse(fs.readFileSync(path.join(path.dirname(selfPath), "..", "package.json"), "utf8"));
  if (typeof manifest.version === "string") repoVersion = manifest.version;
} catch { /* --version can still be supplied explicitly */ }
const targetVersion = option("--version", repoVersion);
if (!targetVersion) usageError("--version is required when the repository manifest cannot be read");

const timeoutMs = positiveInt("--timeout", 180000);
const pollMs = positiveInt("--poll", 250);
const delayMs = positiveInt("--delay", 2000);
const logPath = path.join(dshHome, "dsh-purge-safe", "restart-watch.log");
// Test hooks: a harmless dummy image can exercise the real stop/relaunch path
// without ever touching the user's running DSH desktop process.
const desktopImage = String(process.env.DSH_PURGE_RESTART_IMAGE || "DeepSeek Harness.exe");
if (!/^[A-Za-z0-9._ -]+\.exe$/i.test(desktopImage)) usageError("DSH_PURGE_RESTART_IMAGE must be a Windows image name");
const desktopExeOverride = process.env.DSH_PURGE_RESTART_EXE || "";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function log(message) {
  const line = `${new Date().toISOString()} ${message}`;
  try {
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.appendFileSync(logPath, `${line}\n`, "utf8");
  } catch { /* logging must not stop the watchdog */ }
  if (!detach || isWorker) process.stdout.write(`[restart-on-update] ${message}\n`);
}

function winQuote(value) {
  const text = String(value);
  if (text !== "" && /^[A-Za-z0-9_.:/\\-]+$/.test(text)) return text;
  return `"${text.replaceAll('"', '\\"')}"`;
}

function psQuote(value) {
  return `'${String(value ?? "").replaceAll("'", "''")}'`;
}

function spawnDetachedWorker() {
  const args = [
    selfPath,
    "--worker",
    "--profile", profile,
    "--dsh-home", dshHome,
    "--version", targetVersion,
    "--timeout", String(timeoutMs),
    "--poll", String(pollMs),
    "--delay", String(delayMs),
  ];
  if (dryRun) args.push("--dry-run");
  let pid = 0;
  if (process.platform === "win32") {
    // WMI Create puts the watcher outside this shell's process tree, so it
    // survives the desktop app being restarted by its own watch event.
    const commandLine = [process.execPath, ...args].map(winQuote).join(" ");
    const script =
      "$ErrorActionPreference='Stop';" +
      `$r=Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine=${psQuote(commandLine)}; CurrentDirectory=${psQuote(path.dirname(selfPath))} };` +
      "if(-not $r -or $r.ReturnValue -ne 0){throw ('Win32_Process.Create '+$r.ReturnValue)};" +
      "[Console]::Out.Write($r.ProcessId)";
    const result = spawnSync("powershell.exe", [
      "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-Command", script,
    ], { encoding: "utf8", windowsHide: true, timeout: 20000 });
    if (result.status === 0) pid = Number(String(result.stdout || "").trim()) || 0;
  }
  if (!pid) {
    const child = spawn(process.execPath, args, {
      detached: true,
      stdio: "ignore",
      cwd: path.dirname(selfPath),
      windowsHide: true,
      shell: false,
    });
    child.unref();
    pid = child.pid || 0;
  }
  return { pid, logPath, profile, targetVersion, dryRun };
}

if (detach && !isWorker) {
  const armed = spawnDetachedWorker();
  process.stdout.write(`[restart-on-update] armed ${JSON.stringify(armed)}\n`);
  process.exit(0);
}

function readJsonUtf8(file) {
  let text = fs.readFileSync(file, "utf8");
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  return JSON.parse(text);
}

function inspectProfile() {
  const profileDir = path.join(dshHome, "profiles", profile);
  let manifest;
  try {
    manifest = readJsonUtf8(path.join(profileDir, "package.json"));
  } catch (error) {
    return { ready: false, profileDir, error: `profile manifest: ${error.message}` };
  }
  let installedVersion = "";
  try {
    const installed = readJsonUtf8(path.join(profileDir, "node_modules", "dsh-purge-safe", "package.json"));
    if (typeof installed.version === "string") installedVersion = installed.version;
  } catch { /* not installed yet */ }
  const dependency = typeof manifest.dependencies?.["dsh-purge-safe"] === "string"
    ? manifest.dependencies["dsh-purge-safe"]
    : "";
  const selected = Array.isArray(manifest.dsh?.profile?.bundles)
    && manifest.dsh.profile.bundles.includes("dsh-purge-safe");
  const ready = dependency !== "" && selected && installedVersion === targetVersion;
  return { ready, profileDir, dependency, selected, installedVersion };
}

function findRunningDesktopExecutable() {
  if (process.platform === "win32") {
    const image = desktopImage.replaceAll("'", "''");
    const script =
      "$ErrorActionPreference='SilentlyContinue';" +
      `$p=Get-CimInstance Win32_Process -Filter "Name='${image}'" | Sort-Object CreationDate | Select-Object -First 1 -ExpandProperty ExecutablePath;` +
      "if($p){[Console]::Out.Write($p)}";
    try {
      const result = spawnSync("powershell.exe", [
        "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-Command", script,
      ], { encoding: "utf8", windowsHide: true, timeout: 15000 });
      const found = String(result.stdout || "").trim();
      if (found && fs.existsSync(found)) return found;
    } catch { /* fall through */ }
  }
  return "";
}

async function waitDesktopGone(timeoutMs) {
  if (process.platform !== "win32") return true;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = spawnSync("tasklist", ["/FI", `IMAGENAME eq ${desktopImage}`, "/NH"], {
      encoding: "utf8", windowsHide: true,
    });
    if (!String(result.stdout || "").toLowerCase().includes(desktopImage.toLowerCase())) return true;
    await sleep(200);
  }
  return false;
}

function launchWindowsGui(exe, logLine) {
  const commandLine = `${winQuote(exe)} --updated`;
  const script =
    "$ErrorActionPreference='Stop';" +
    `$r=Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine=${psQuote(commandLine)}; CurrentDirectory=${psQuote(path.dirname(exe))} };` +
    "if(-not $r -or $r.ReturnValue -ne 0){throw ('Win32_Process.Create '+$r.ReturnValue)}";
  const result = spawnSync("powershell.exe", [
    "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-Command", script,
  ], { encoding: "utf8", windowsHide: true, timeout: 20000 });
  if (result.status === 0) return true;
  logLine(`WMI relaunch failed (${String(result.stderr || result.stdout || "").trim()}); trying detached spawn`);
  try {
    const child = spawn(exe, ["--updated"], {
      detached: true, stdio: "ignore", cwd: path.dirname(exe), windowsHide: true, shell: false,
    });
    child.unref();
    return true;
  } catch (error) {
    logLine(`detached relaunch failed: ${error.message}`);
    return false;
  }
}

async function restartDshDesktop() {
  if (profile !== "desktop") {
    return { ok: false, error: "automatic relaunch is implemented for the official desktop profile; use the installer in the Web host's terminal" };
  }
  if (process.platform === "win32") {
    const executable = desktopExeOverride || process.env.DSH_DESKTOP_EXE || findRunningDesktopExecutable();
    if (!executable || !fs.existsSync(executable)) return { ok: false, error: `cannot locate the running ${desktopImage}` };
    log(`restarting desktop exe=${executable}`);
    const killed = spawnSync("taskkill", ["/IM", desktopImage, "/F", "/T"], { encoding: "utf8", windowsHide: true, timeout: 20000 });
    log(`taskkill exit=${killed.status}`);
    if (!(await waitDesktopGone(20000))) return { ok: false, error: "DESKTOP_STILL_RUNNING" };
    if (!launchWindowsGui(executable, log)) return { ok: false, error: "DESKTOP_RELAUNCH_FAILED" };
    return { ok: true, executable };
  }
  if (process.platform === "darwin") {
    const bundle = process.env.DSH_DESKTOP_APP || "/Applications/DeepSeek Harness.app";
    if (!fs.existsSync(bundle)) return { ok: false, error: "cannot locate DeepSeek Harness.app" };
    log(`restarting desktop app=${bundle}`);
    spawnSync("osascript", ["-e", "tell application \"DeepSeek Harness\" to quit"], { encoding: "utf8", timeout: 15000 });
    await sleep(1800);
    const opened = spawnSync("open", ["-a", bundle], { encoding: "utf8", timeout: 15000 });
    if (opened.status !== 0) return { ok: false, error: "DESKTOP_RELAUNCH_FAILED" };
    return { ok: true, executable: bundle };
  }
  return { ok: false, error: "automatic desktop relaunch is not implemented on this platform" };
}

log(`watch started pid=${process.pid} profile=${profile} home=${dshHome} target=${targetVersion} timeout=${timeoutMs}ms poll=${pollMs}ms delay=${delayMs}ms`);
const deadline = Date.now() + timeoutMs;
let state = inspectProfile();
while (!state.ready && Date.now() < deadline) {
  await sleep(Math.min(pollMs, Math.max(25, deadline - Date.now())));
  state = inspectProfile();
}
if (!state.ready) {
  log(`timeout: installed=${state.installedVersion || "none"} selected=${state.selected === true} dependency=${state.dependency ? "present" : "missing"}${state.error ? ` error=${state.error}` : ""}`);
  process.exit(2);
}
log(`ready: dsh-purge-safe@${state.installedVersion} selected=true dependency=${state.dependency}`);
await sleep(delayMs);
const verified = inspectProfile();
if (!verified.ready) {
  log(`cancelled: target state changed during settle delay (installed=${verified.installedVersion || "none"} selected=${verified.selected === true})`);
  process.exit(3);
}
if (dryRun) {
  log(`dry-run: would restart DSH for profile=${profile}`);
  process.exit(0);
}
const restarted = await restartDshDesktop();
if (!restarted.ok) {
  log(`restart failed: ${restarted.error}`);
  process.exit(4);
}
log(`restart requested: profile=${profile} executable=${restarted.executable}`);
process.exit(0);
