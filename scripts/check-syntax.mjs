#!/usr/bin/env node
/**
 * 全仓语法检查：对 lib/ bin/ scripts/ test/ 与根目录入口逐一跑 `node --check`。
 * 不依赖 bash，所以 Windows / macOS / Linux 结果一致。
 *
 * 用法：
 *   node scripts/check-syntax.mjs           # 只报失败
 *   node scripts/check-syntax.mjs --list    # 顺带列出检查了哪些文件
 *   node scripts/check-syntax.mjs --json    # 机器可读结果
 */
import { readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const jsonOut = args.includes("--json");
const listAll = args.includes("--list");

const DIRS = ["lib", "bin", "scripts", "test", "presets"];
// 根目录只查真正的脚本入口；cordis.patch.yml 是 YAML，不归这里管。
const FILES = ["client.js"];
const EXT = /\.(?:js|mjs|cjs)$/;

function walk(dir) {
  const out = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of entries) {
    if (ent.name === "node_modules" || ent.name.startsWith(".")) continue;
    const fp = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(fp));
    else if (EXT.test(ent.name)) out.push(fp);
  }
  return out;
}

const targets = [];
for (const d of DIRS) targets.push(...walk(join(root, d)));
for (const f of FILES) {
  if (!EXT.test(f)) continue;
  try {
    if (statSync(join(root, f)).isFile()) targets.push(join(root, f));
  } catch {
    /* 可选入口不存在就跳过 */
  }
}

const failures = [];
for (const fp of targets) {
  const r = spawnSync(process.execPath, ["--check", fp], { encoding: "utf8" });
  if (r.status !== 0) {
    failures.push({ file: relative(root, fp), out: (r.stderr || r.stdout || "").trim() });
  }
}

if (jsonOut) {
  process.stdout.write(
    JSON.stringify({ ok: failures.length === 0, checked: targets.length, failures }, null, 2) + "\n",
  );
} else {
  if (listAll) for (const fp of targets) console.log("  ok  " + relative(root, fp));
  for (const f of failures) {
    console.error("FAIL " + f.file);
    console.error(f.out.split("\n").slice(0, 8).map((l) => "     " + l).join("\n"));
  }
  console.log(
    `${failures.length === 0 ? "OK" : "FAIL"} syntax: ${targets.length - failures.length}/${targets.length} files`,
  );
}
process.exit(failures.length === 0 ? 0 : 1);
