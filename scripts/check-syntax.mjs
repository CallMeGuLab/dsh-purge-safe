import { spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL("..", import.meta.url)));
const roots = ["lib", "scripts", "bin", "test", "client.js", "verify-patches.js"];
const files = [];

function walk(path) {
  const stat = statSync(path);
  if (stat.isDirectory()) {
    for (const name of readdirSync(path)) {
      if (name === "node_modules" || name === ".git") continue;
      walk(join(path, name));
    }
  } else if (/\.(?:js|mjs|cjs)$/.test(path)) {
    files.push(path);
  }
}

for (const entry of roots) walk(join(root, entry));
let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8", windowsHide: true });
  if (result.status !== 0) {
    failed += 1;
    console.error(`❌ ${relative(root, file)}`);
    if (result.stderr) console.error(result.stderr.trim());
  }
}
if (failed) {
  console.error(`Syntax check failed: ${failed}/${files.length}`);
  process.exit(1);
}
console.log(`Syntax checks passed: ${files.length} files`);
