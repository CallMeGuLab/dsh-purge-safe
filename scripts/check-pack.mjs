import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = join(fileURLToPath(new URL("..", import.meta.url)));
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const result = spawnSync(npm, ["pack", "--dry-run", "--json"], {
  cwd: root,
  encoding: "utf8",
  shell: process.platform === "win32",
  windowsHide: true,
  maxBuffer: 16 * 1024 * 1024,
});
if (result.status !== 0) {
  console.error(result.stderr || result.stdout);
  process.exit(1);
}
let report;
try {
  report = JSON.parse(result.stdout);
} catch {
  console.error("npm pack --dry-run --json returned invalid JSON");
  process.exit(1);
}
const files = (report[0]?.files || []).map((f) => String(f.path || f.name || ""));
const forbidden = files.filter((path) =>
  (path !== "lib/default-prompt-inject.md" && /(?:^|\/)(?:default-prompt-inject[^/]*\.md|intel\/|docs\/agents\/|\.env|id_rsa|credentials?\.json)/i.test(path))
  || path.endsWith(".bak"));
if (forbidden.length) {
  console.error("Forbidden files in pack:", forbidden.join(", "));
  process.exit(1);
}
if (!files.includes("lib/default-prompt-inject.md")) {
  console.error("Pack is missing the visible default prompt");
  process.exit(1);
}
console.log(`Pack check passed: ${files.length} files, visible prompt included, no secrets`);
