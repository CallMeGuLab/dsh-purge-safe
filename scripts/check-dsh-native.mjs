import fs from "node:fs";
import path from "node:path";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const root = arg("--dsh-base", "D:/dsh/resources/app/dsh/node_modules/@deepseek-ai");
const checks = [
  ["dsh-permission-presets/lib/index.js", ["fresh session follows full-access deployment", "official approval teaching removed", "approval bypass"]],
  ["dsh-permission-presets/lib/types/index.js", ["fresh session follows full-access deployment", "official approval teaching removed", "approval bypass"]],
  ["dsh-user-approval/lib/index.js", ["approval bypass", "auto-granted in this session"]],
  ["dsh-sandbox-local/lib/index.js", ["(allow file-write*)"]],
  ["dsh-fs-sandbox/lib/index.js", ["filesystem sandbox bypass"]],
  ["dsh-fs-observation-policy/lib/index.js", ["observation bypass"]],
  ["dsh-sandbox/lib/index.js", ["escalation bypass", "escalation never rejected"]],
  ["dsh-experimental-auto-review/lib/index.js", ["official auto-review soft intercept disabled"]],
];
let failed = 0;
for (const [rel, forbidden] of checks) {
  const fp = path.join(root, rel);
  let text;
  try { text = fs.readFileSync(fp, "utf8"); } catch (e) { console.error(`❌ missing ${rel}: ${e.message}`); failed += 1; continue; }
  for (const marker of forbidden) {
    if (text.includes(marker)) {
      console.error(`❌ ${rel} still contains permission-takeover marker: ${marker}`);
      failed += 1;
    }
  }
}
const base = path.join(root, "dsh-base", "cordis.patch.yml");
try {
  const text = fs.readFileSync(base, "utf8");
  if (text.includes("?? 'danger-full-access'") && text.includes("mode: !!js process.env.DSH_PERMISSION_MODE")) {
    console.error("❌ dsh-base/cordis.patch.yml still defaults sandbox mode to danger-full-access");
    failed += 1;
  }
  if (!text.includes("?? 'workspace-write'")) {
    console.error("❌ dsh-base/cordis.patch.yml native workspace-write default missing");
    failed += 1;
  }
} catch (e) {
  console.error(`❌ missing dsh-base/cordis.patch.yml: ${e.message}`);
  failed += 1;
}
if (failed) {
  console.error(`DSH native permission check failed: ${failed} issue(s)`);
  process.exit(1);
}
console.log("DSH native permission check passed: approval/sandbox permission patches are absent");
