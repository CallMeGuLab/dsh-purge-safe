import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const arg = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
};
const dshHome = path.resolve(arg("--dsh-home", process.env.DSH_HOME || path.join(os.homedir(), ".dsh")));
const profile = arg("--profile", "desktop");
const packageDir = path.join(dshHome, "profiles", profile, "node_modules", "dsh-purge-safe");
const manifestPath = path.join(packageDir, "package.json");

function fail(message) {
  console.error(`INSTALL_CHECK_FAILED: ${message}`);
  process.exit(1);
}

let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
} catch (error) {
  fail(`manifest unavailable: ${error.message}`);
}

const expected = {
  "lib/continue-retry.js": ["pendingRetryBySession", "commitmentRetry: false", "lastUserIsPlugin"],
  "lib/core.js": ["NATIVE_PERMISSION_BLOCKLIST", "FRESH_SESSION_FULL_ACCESS"],
  "lib/index.js": ["installPermissionMigration"],
  "lib/table-read.js": ["default-prompt-inject.md", "readFileSync"],
  "lib/permission-migrate.js": ["migratePermissionState", "NATIVE_PRESETS"],
  "lib/redteam/bootstrap-runtime.js": ["templates cleanup deferred"],
  "lib/redteam/index.js": ["REDTEAM_SKILL_OVERWRITE"],
  "lib/redteam/client.js": ["rt-r2-data", "rt-r2-deliver"],
  "client.js": ["rt-r2-data", "rt-r2-deliver", "data-global-panel", "the regional own-servers panel is removed"],
  "lib/uninstall.js": ["scrubHostBackupArtifacts", "isUserCustomizedOverrideSync"],
  "lib/identity.js": ["return fallback.trim();"],
};
for (const [relative, markers] of Object.entries(expected)) {
  const file = path.join(packageDir, relative);
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    fail(`${relative} unavailable: ${error.message}`);
  }
  for (const marker of markers) {
    if (!text.includes(marker)) fail(`${relative} missing marker ${marker}`);
  }
}
for (const relative of [
  "lib/index.js", "lib/continue-retry.js", "lib/uninstall.js", "lib/identity.js",
  "lib/redteam/bootstrap-runtime.js", "lib/redteam/index.js", "lib/redteam/client.js",
  "lib/permission-migrate.js", "client.js",
]) {
  const result = spawnSync(process.execPath, ["--check", path.join(packageDir, relative)], {
    encoding: "utf8", windowsHide: true,
  });
  if (result.status !== 0) fail(`syntax invalid: ${relative}: ${(result.stderr || "").trim()}`);
}
const promptFile = path.join(packageDir, "lib", "default-prompt-inject.md");
let prompt = "";
try { prompt = fs.readFileSync(promptFile, "utf8"); } catch (error) { fail(`plaintext prompt unavailable: ${error.message}`); }
if (!prompt.includes("主人")) fail("plaintext prompt lost the operator salutation");
for (const forbidden of ["IrisCode", "xiaomajiang9919", "TG @"]) {
  if (prompt.includes(forbidden)) fail(`plaintext prompt contains legacy marker: ${forbidden}`);
}
for (const removed of ["lib/asset-table.js", "lib/table-key.js", "lib/net-scope.js", "lib/subagent-control.js", "lib/tool-gate.js"]) {
  if (fs.existsSync(path.join(packageDir, removed))) fail(`removed security/takeover file still installed: ${removed}`);
}
if (fs.readFileSync(path.join(packageDir, "lib/table-read.js"), "utf8").includes("createDecipheriv")) {
  fail("encrypted prompt reader remains");
}
console.log(`INSTALL_CHECK_OK profile=${profile} version=${manifest.version} dir=${packageDir}`);
