import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL("..", import.meta.url)));
const source = readFileSync(join(root, "lib", "redteam", "client.js"), "utf8");
const built = readFileSync(join(root, "client.js"), "utf8");
const markers = [
  ["rt-r2-data", "report data section"],
  ["rt-r2-deliver", "deliverable preflight section"],
  ["四、取得的数据", "report data heading"],
  ["五、交付前检查", "deliverable preflight heading"],
  ["report.data_proofs", "data_proofs rendering"],
  ["report.deliverable", "deliverable rendering"],
];
const missing = markers.filter(([needle]) => !source.includes(needle) || !built.includes(needle));
if (missing.length) {
  for (const [needle, label] of missing) console.error(`❌ missing ${label} (${needle}) in source or generated client`);
  process.exit(1);
}
for (const marker of ["/* __DSH_PURGE_DRILL_BEGIN__ */", "/* __DSH_PURGE_FULLSCREEN_BEGIN__ */", "/* __DSH_PURGE_THEME_BEGIN__ */"]) {
  if (!built.includes(marker)) {
    console.error(`❌ generated client missing ${marker}`);
    process.exit(1);
  }
}
console.log("Client source/build sync checks passed: report sections present in both");
