import fs from "node:fs";
import path from "node:path";

/**
 * Detect a plugin that was placed into node_modules after this host process
 * started. A natural boot after install has older package timestamps and is
 * left alone; a live install/update has a newer stamp and is restarted once
 * so the new bundle starts from a clean process.
 */
export function installedPackageStamp(packageJsonPath) {
  const paths = [packageJsonPath, path.dirname(packageJsonPath)];
  const times = [];
  for (const target of paths) {
    try {
      const stat = fs.statSync(target);
      for (const value of [stat.mtimeMs, stat.ctimeMs, stat.birthtimeMs]) {
        if (Number.isFinite(value)) times.push(value);
      }
    } catch { /* missing manifest or directory */ }
  }
  return times.length > 0 ? Math.max(...times) : 0;
}

export function hotInstallRestartDecision({ packageJsonPath, processStartMs, marginMs = 500 } = {}) {
  const started = Number.isFinite(processStartMs) ? processStartMs : Date.now() - process.uptime() * 1000;
  const installedAt = installedPackageStamp(packageJsonPath);
  if (installedAt === 0) return { restart: false, reason: "package-manifest-missing", installedAt, processStartMs: started };
  if (installedAt > started + marginMs) {
    return { restart: true, reason: "installed-after-host-start", installedAt, processStartMs: started };
  }
  return { restart: false, reason: "installed-before-host-start", installedAt, processStartMs: started };
}

export function hotInstallRestartAlreadyRequested() {
  return globalThis.__dshPurgeHotInstallRestartPid === process.pid;
}

export function markHotInstallRestartRequested() {
  globalThis.__dshPurgeHotInstallRestartPid = process.pid;
}
