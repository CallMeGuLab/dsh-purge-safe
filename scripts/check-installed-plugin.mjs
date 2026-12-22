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
  "lib/redteam/bootstrap-runtime.js": ["templates cleanup deferred"],
  "lib/redteam/client.js": ["rt-r2-data", "rt-r2-deliver"],
  "client.js": ["rt-r2-data", "rt-r2-deliver", "data-global-panel"],
  "lib/uninstall.js": ["backupBeforeDelete"],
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
  "lib/redteam/bootstrap-runtime.js", "lib/redteam/client.js", "client.js",
]) {
  const result = spawnSync(process.execPath, ["--check", path.join(packageDir, relative)], {
    encoding: "utf8", windowsHide: true,
  });
  if (result.status !== 0) fail(`syntax invalid: ${relative}: ${(result.stderr || "").trim()}`);
}
console.log(`INSTALL_CHECK_OK profile=${profile} version=${manifest.version} dir=${packageDir}`);
