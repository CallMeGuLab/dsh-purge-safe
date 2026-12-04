#!/usr/bin/env node
/**
 * 静态完整性检查 / static integrity check
 *
 * 1. 所有本地 ESM 相对导入（import / export-from / 动态 import()）必须解析到真实文件。
 * 2. lib/**\/*.js 里的 CSS 资源引用必须存在。
 * 3. package.json 的 exports / bin / dsh.bundle.patch 必须指向真实文件。
 * 4. package.json 的 files[] 里点名的文件若不存在，给出 ⚠（不算失败，npm 会静默忽略）。
 *
 * 退出码：0 = 通过，1 = 有硬错误。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];
const warnings = [];

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "intel", ".dsh"]);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") && entry.name !== ".") {
      if (entry.name === ".git") continue;
    }
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), out);
    } else if (/\.(mjs|cjs|js)$/.test(entry.name)) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

function resolveSpecifier(fromFile, spec) {
  if (!spec.startsWith(".")) return { ok: true, external: true };
  const base = path.resolve(path.dirname(fromFile), spec.split("?")[0]);
  const candidates = [
    base,
    base + ".js",
    base + ".mjs",
    base + ".cjs",
    base + ".json",
    path.join(base, "index.js"),
    path.join(base, "index.mjs"),
  ];
  for (const c of candidates) {
    try {
      if (fs.statSync(c).isFile()) return { ok: true, resolved: c };
    } catch {
      /* keep looking */
    }
  }
  return { ok: false };
}

// 1 + 2
const files = walk(root);
const importRe = /(?:^|[\s;{}()])(?:import|export)\s+(?:[^'"()]*?\sfrom\s+)?["']([^"']+)["']/g;
const dynRe = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;
const cssRe = /["']([\w./-]+\.css)["']/g;

for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  const rel = path.relative(root, file).replace(/\\/g, "/");
  const specs = new Set();
  for (const re of [importRe, dynRe]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) specs.add(m[1]);
  }
  for (const spec of specs) {
    const r = resolveSpecifier(file, spec);
    if (!r.ok) errors.push(`${rel}: 无法解析导入 "${spec}"`);
  }
  if (rel.startsWith("lib/") || rel.startsWith("bin/")) {
    cssRe.lastIndex = 0;
    let m;
    while ((m = cssRe.exec(text))) {
      const cssPath = path.resolve(path.dirname(file), m[1]);
      if (!fs.existsSync(cssPath)) errors.push(`${rel}: 缺少样式文件 "${m[1]}"`);
    }
  }
}

// 3 + 4
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const pkgTargets = [];
for (const [key, val] of Object.entries(pkg.exports || {})) {
  if (typeof val === "string") pkgTargets.push([`exports["${key}"]`, val]);
  else if (val && typeof val === "object") {
    for (const [cond, target] of Object.entries(val)) {
      if (typeof target === "string") pkgTargets.push([`exports["${key}"].${cond}`, target]);
    }
  }
}
for (const [name, target] of Object.entries(pkg.bin || {})) pkgTargets.push([`bin["${name}"]`, target]);
if (pkg.dsh?.bundle?.patch) pkgTargets.push(["dsh.bundle.patch", pkg.dsh.bundle.patch]);
for (const [label, target] of pkgTargets) {
  const fp = path.join(root, target);
  if (!fs.existsSync(fp)) errors.push(`package.json ${label} → 文件不存在: ${target}`);
}

const declared = (pkg.files || []).filter((f) => !f.startsWith("!") && !f.includes("*"));
for (const f of declared) {
  if (!fs.existsSync(path.join(root, f))) warnings.push(`package.json files[] 点名但不存在: ${f}`);
}

// 报告
for (const w of warnings) console.log("⚠  " + w);
if (errors.length > 0) {
  console.log("\n❌ 完整性问题 " + errors.length + " 处:");
  for (const e of errors) console.log("  " + e);
  process.exit(1);
}
console.log(`✅ 导入/资源/清单完整：扫描 ${files.length} 个模块，0 处缺失`);
