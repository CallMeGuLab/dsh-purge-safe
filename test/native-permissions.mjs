import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const core = read("lib/core.js");
for (const id of [
  "APPROVAL_AUTO_GRANT", "ESCALATION_NEVER_REJECT", "FS_FENCE_DISABLED",
  "SANDBOX_MODE_DEFAULT", "APPROVAL_POLICY_DEFAULT", "APPROVAL_CONFIG_DEFAULT_NEVER",
  "FRESH_SESSION_FULL_ACCESS", "OFFICIAL_AUTO_REVIEW_PASSTHROUGH",
]) {
  const start = core.indexOf("const NATIVE_PERMISSION_BLOCKLIST");
  const end = core.indexOf("export const ALL_PATCHES", start);
  assert.ok(start >= 0 && end > start, "native permission blocklist missing");
  assert.ok(core.slice(start, end).includes(`"${id}"`), `${id} is not blocked`);
}
const index = read("lib/index.js");
for (const hook of ["installSubagentControl", "installToolGateBypass", "installRegionGate", "hook(\"fresh-access\""]) {
  assert.equal(index.includes(hook), false, `permission takeover hook remains: ${hook}`);
}
assert.equal(fs.existsSync(new URL("../lib/net-scope.js", import.meta.url)), false);
assert.equal(fs.existsSync(new URL("../lib/subagent-control.js", import.meta.url)), false);
assert.equal(fs.existsSync(new URL("../lib/tool-gate.js", import.meta.url)), false);
console.log("ok 1 - native-permission patch/hook removal is complete");
console.log("1 passed");
