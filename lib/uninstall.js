import fs from "node:fs";
import { promises as fsp } from "node:fs";
import path from "node:path";
import * as core from "./core.js";
import * as hostctl from "./host.js";
import * as rules from "./rules.js";
import * as updater from "./update.js";
import { clearDrillGrant } from "./drill-grant.js";
import { clearOwnedSelectedDefault, removeStaleAgentPresetDir } from "./preset-default.js";

export function wasApplied(state) {
  if (!state) return false;
  if (state.has_backup) return true;
  if (Number(state.patches_applied) > 0) return true;
  return [state.shim_cmd, state.shim_ps1, state.shim_bin].includes("patched");
}

export function shouldDeletePluginTree(dir, dshHome = core.findDshHome()) {
  if (!dir) return false;
  let real;
  try {
    real = fs.realpathSync(dir);
  } catch {
    real = path.resolve(dir);
  }
  const n = real.replace(/[/\\]+/g, "/").toLowerCase();
  if (n.includes("/node_modules/dsh-purge-safe")) return true;
  let home;
  try {
    home = fs.realpathSync(dshHome);
  } catch {
    home = path.resolve(dshHome);
  }
  const homeN = home.replace(/[/\\]+/g, "/").toLowerCase();
  return n.startsWith(`${homeN}/profiles/`);
}

function isPurgeBundleItem(item) {
  if (typeof item === "string") return item === "dsh-purge-safe" || item.startsWith("dsh-purge-safe@");
  const id = item && (item.id || item.name || item.package);
  return id === "dsh-purge-safe";
}

function stripPurgeFromList(list) {
  if (!Array.isArray(list)) return { list, changed: false };
  const next = list.filter((item) => !isPurgeBundleItem(item));
  return { list: next, changed: next.length !== list.length };
}

export function stripPluginFromPackage(pkg) {
  if (!pkg || typeof pkg !== "object") return false;
  let changed = false;
  for (const key of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
    if (pkg[key] && Object.prototype.hasOwnProperty.call(pkg[key], "dsh-purge-safe")) {
      delete pkg[key]["dsh-purge-safe"];
      changed = true;
    }
  }
  for (const key of ["bundles", "plugins"]) {
    const { list, changed: c } = stripPurgeFromList(pkg[key]);
    if (c) {
      pkg[key] = list;
      changed = true;
    }
  }
  const profile = pkg.dsh && pkg.dsh.profile;
  if (profile && typeof profile === "object") {
    for (const key of ["bundles", "plugins"]) {
      const { list, changed: c } = stripPurgeFromList(profile[key]);
      if (c) {
        profile[key] = list;
        changed = true;
      }
    }
  }
  return changed;
}

function readJson(fp) {
  try {
    return JSON.parse(fs.readFileSync(fp, "utf8"));
  } catch {
    return null;
  }
}

function writeJson(fp, value) {
  fs.writeFileSync(fp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function pkgMentionsPurge(pkg) {
  if (!pkg) return false;
  for (const key of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
    if (pkg[key] && Object.prototype.hasOwnProperty.call(pkg[key], "dsh-purge-safe")) return true;
  }
  for (const key of ["bundles", "plugins"]) {
    if (Array.isArray(pkg[key]) && pkg[key].some(isPurgeBundleItem)) return true;
  }
  const profile = pkg.dsh && pkg.dsh.profile;
  if (profile && typeof profile === "object") {
    for (const key of ["bundles", "plugins"]) {
      if (Array.isArray(profile[key]) && profile[key].some(isPurgeBundleItem)) return true;
    }
  }
  return false;
}

export function listInstalledProfiles(dshHome = core.findDshHome()) {
  const root = path.join(dshHome, "profiles");
  if (!fs.existsSync(root)) return [];
  let names = [];
  try {
    names = fs.readdirSync(root);
  } catch {
    return [];
  }
  const out = [];
  for (const name of names) {
    const dir = path.join(root, name);
    const pkgPath = path.join(dir, "package.json");
    const pkg = readJson(pkgPath);
    const nm = path.join(dir, "node_modules", "dsh-purge-safe");
    if (!pkgMentionsPurge(pkg) && !fs.existsSync(nm)) continue;
    const spec = pkg?.dependencies?.["dsh-purge-safe"] || pkg?.devDependencies?.["dsh-purge-safe"] || "";
    out.push({ name, dir, spec: String(spec || ""), pkgPath, hasModule: fs.existsSync(nm) });
  }
  return out;
}

async function unlinkIfExists(fp) {
  try {
    await fsp.unlink(fp);
    return true;
  } catch (e) {
    if (e && e.code === "ENOENT") return false;
    throw e;
  }
}

async function rmIfExists(fp) {
  try {
    await fsp.rm(fp, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

export function uninstallBackupRoot(dshHome) {
  return path.join(
    dshHome,
    "dsh-purge-safe-uninstall-backups",
    new Date().toISOString().replace(/[:.]/g, "-"),
  );
}

export async function backupBeforeDelete(src, backupRoot, label, backups) {
  if (!fs.existsSync(src)) return false;
  await fsp.mkdir(backupRoot, { recursive: true });
  const dest = path.join(backupRoot, label);
  await fsp.cp(src, dest, { recursive: true, force: true });
  backups.push(dest);
  return true;
}

async function removeOverride(dshHome, backupRoot, backups) {
  const fp = core.findOverrideFile(dshHome);
  if (!fs.existsSync(fp)) return { path: fp, removed: false };
  // A file the user edited is theirs and must survive.  A pristine bundled
  // default is plugin-created state and is removed so an upstream install is
  // not left with a leftover prompt file.
  if (core.isUserCustomizedOverrideSync(dshHome)) return { path: fp, removed: false, kept: true };
  const ok = await unlinkIfExists(fp);
  return { path: fp, removed: ok };
}

async function resetRules(dshHome, backupRoot, backups) {
  const dir = rules.rulesDir(dshHome);
  // Rules are user-authored data.  Never reset or delete the directory from an
  // uninstall path; absence is already the native state.
  return { rules_dir: dir, rules_dir_removed: false, kept: fs.existsSync(dir) };
}

function collectCleanupDirs(profiles, dshHome) {
  const seen = new Set();
  const cleanup = [];
  const remember = (dir) => {
    if (!dir) return;
    let real;
    try {
      real = fs.realpathSync(dir);
    } catch {
      real = path.resolve(dir);
    }
    const key = real.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    cleanup.push(real);
  };

  for (const p of profiles) {
    const nm = path.join(p.dir, "node_modules", "dsh-purge-safe");
    if (!fs.existsSync(nm)) continue;
    let real;
    try {
      real = fs.realpathSync(nm);
    } catch {
      real = path.resolve(nm);
    }
    if (shouldDeletePluginTree(real, dshHome)) remember(real);
    if (path.resolve(nm).toLowerCase() !== real.toLowerCase()) remember(nm);
  }

  const dataDir = path.join(dshHome, "dsh-purge-safe");
  remember(dataDir);

  const root = updater.pluginRoot();
  if (shouldDeletePluginTree(root, dshHome)) remember(root);

  return cleanup;
}

async function scrubHostBackupArtifacts() {
  const roots = [];
  try { roots.push(...core.enumeratePatchAiBases({ discover: true })); } catch { /* best effort */ }
  try { roots.push(...core.listShimDirsForPatch()); } catch { /* best effort */ }
  const seen = new Set();
  const removed = [];
  const errors = [];
  async function walk(dir, depth = 0) {
    if (depth > 12) return;
    let entries = [];
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const fp = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        await walk(fp, depth + 1);
      } else if (entry.isFile() && entry.name.endsWith(".dshpurge.bak")) {
        const key = fp.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        try { await fsp.unlink(fp); removed.push(fp); } catch (e) { errors.push([fp, String(e?.message || e)]); }
      }
    }
  }
  for (const root of roots) {
    if (!root) continue;
    try {
      const st = await fsp.stat(root);
      if (st.isDirectory()) await walk(root);
      else if (fpLower(root).endsWith(".dshpurge.bak")) {
        await fsp.unlink(root).then(() => removed.push(root)).catch((e) => errors.push([root, String(e?.message || e)]));
      }
    } catch { /* not present */ }
  }
  return { removed, errors };
}

function fpLower(fp) { return String(fp).toLowerCase(); }

function unregisterProfiles(profiles) {
  const stripped = [];
  const errors = [];
  for (const p of profiles) {
    try {
      const pkg = readJson(p.pkgPath) || {};
      if (stripPluginFromPackage(pkg)) {
        writeJson(p.pkgPath, pkg);
        stripped.push(p.name);
      }
    } catch (e) {
      errors.push({ profile: p.name, error: String(e && e.message ? e.message : e) });
    }
  }
  return { stripped, errors };
}

export async function uninstallPurge() {
  const state = await core.gatherState();
  const applied = wasApplied(state);
  const dshHome = state.dsh_home || core.findDshHome();
  const report = {
    ok: true,
    applied,
    reverted: false,
    needRestart: true,
    patches: null,
    shim: null,
    flash: null,
    override: null,
    rules: null,
    userBackups: [],
    backupScrub: null,
    profiles: [],
    cleanup: [],
    errors: [],
  };
  const backupRoot = uninstallBackupRoot(dshHome);

  try {
    report.patches = await core.revertAllHosts();
    if (applied || (report.patches?.reverted?.length || 0) > 0) report.reverted = true;
  } catch (e) {
    report.errors.push(`revert patches: ${e.message || e}`);
  }
  if (applied && (report.patches?.errors?.length || report.errors.some((e) => /^revert patches:/.test(e)))) {
    report.ok = false;
    report.needRestart = false;
    report.cleanup = [];
    return report;
  }

  try {
    report.shim = await core.revertAllShims();
    if (state.shim_cmd === "patched" || state.shim_ps1 === "patched" || state.shim_bin === "patched") {
      report.reverted = true;
    }
  } catch (e) {
    report.errors.push(`revert shims: ${e.message || e}`);
  }

  try {
    report.flash = core.revertCmdFlash(state.ai_base, dshHome);
  } catch (e) {
    report.errors.push(`revert flash: ${e.message || e}`);
  }

  try {
    report.backupScrub = await scrubHostBackupArtifacts();
    for (const [fp, error] of report.backupScrub.errors || []) {
      report.errors.push(`remove backup ${fp}: ${error}`);
    }
  } catch (e) {
    report.errors.push(`scrub host backups: ${e.message || e}`);
  }

  try {
    report.override = await removeOverride(dshHome, backupRoot, report.userBackups);
  } catch (e) {
    report.errors.push(`remove override: ${e.message || e}`);
  }

  try {
    report.rules = await resetRules(dshHome, backupRoot, report.userBackups);
  } catch (e) {
    report.errors.push(`reset rules: ${e.message || e}`);
  }

  try {
    report.presetDefault = clearOwnedSelectedDefault({ dshHome });
    report.stalePresetDir = removeStaleAgentPresetDir(dshHome, "redteam");
  } catch (e) {
    report.errors.push(`clear selectedDefault: ${e.message || e}`);
  }

  const profiles = listInstalledProfiles(dshHome);
  report.profiles = profiles.map((p) => p.name);
  const unreg = unregisterProfiles(profiles);
  report.stripped = unreg.stripped;
  report.errors.push(...unreg.errors.map((x) => `${x.profile}: ${x.error}`));
  if (unreg.errors.length) {
    report.ok = false;
    report.needRestart = false;
    report.cleanup = [];
    report.drillGrantCleared = false;
    return report;
  }

  try {
    report.drillGrantCleared = clearDrillGrant(dshHome);
  } catch (e) {
    report.ok = false;
    report.needRestart = false;
    report.cleanup = [];
    report.errors.push(`clear drill grant: ${e.message || e}`);
    return report;
  }

  report.cleanup = collectCleanupDirs(profiles, dshHome);
  return report;
}

export function scheduleCleanupRestart(opts = {}) {
  hostctl.scheduleCleanupRestart(opts);
}
