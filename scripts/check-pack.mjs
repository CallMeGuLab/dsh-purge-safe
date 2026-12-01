#!/usr/bin/env node
/**
 * 打包体检：`npm pack --dry-run` 之后检查"该进的进了、不该进的没进"。
 *
 * 为什么需要：`lib/default-prompt-inject*.md` 与 `intel/` 在 .gitignore 里挡着，
 * 但 .gitignore 管不到 npm 的打包清单；package.json 的 files / .npmignore 一旦改动，
 * 明文提示词或本地 CVE 缓存就可能被打进 tgz。发布前跑一遍，比事后删包便宜。
 *
 * 用法：
 *   node scripts/check-pack.mjs            # 人读
 *   node scripts/check-pack.mjs --json     # 机器可读
 */
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const JSON_OUT = new Set(process.argv.slice(2)).has("--json");

const REQUIRED = [
  "package.json",
  "LICENSE",
  "NOTICE",
  "client.js",
  "lib/core.js",
  "lib/index.js",
  "bin/dsh-purge-safe.js",
  "cordis.patch.yml",
];

// 任何一条命中就发红：这些内容只允许留在本机。
const FORBIDDEN = [
  { re: /^lib\/default-prompt-inject.*\.md$/i, why: "明文默认提示词" },
  { re: /^default-prompt-inject.*\.md$/i, why: "明文默认提示词" },
  { re: /^intel\//, why: "本地 CVE / 情报缓存" },
  { re: /^docs\/agents\//, why: "本机 AI 工作区文档" },
  { re: /\.(tgz|asar|bak|log)$/i, why: "构建/备份产物" },
  { re: /(^|\/)\.env(\.|$)/, why: "环境变量文件" },
  { re: /(^|\/)(id_rsa|id_ed25519|credentials\.json)$/i, why: "私钥/凭据" },
  { re: /\.(pem|key|p12|pfx|keystore|jks)$/i, why: "证书/私钥" },
];

const r = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["pack", "--dry-run", "--json"], {
  cwd: root,
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});
if (r.status !== 0) {
  console.error("npm pack 失败：\n" + (r.stderr || r.stdout || "").trim());
  process.exit(1);
}

let parsed;
try {
  parsed = JSON.parse(r.stdout);
} catch {
  console.error("npm pack --json 输出不是 JSON：\n" + String(r.stdout).slice(0, 400));
  process.exit(1);
}

const pkg = Array.isArray(parsed) ? parsed[0] : parsed;
const files = (pkg?.files || []).map((f) => f.path);
const errors = [];
const warnings = [];

for (const req of REQUIRED) {
  if (!files.includes(req)) errors.push(`缺少必需文件：${req}`);
}
for (const f of files) {
  for (const rule of FORBIDDEN) {
    if (rule.re.test(f)) errors.push(`不该打包：${f}（${rule.why}）`);
  }
}
if (files.length === 0) errors.push("打包清单为空，files/.npmignore 配置可能被改坏了");
if (!files.some((f) => f.startsWith("scripts/"))) warnings.push("scripts/ 没进包，安装脚本类功能会缺文件");
if (!files.some((f) => f.startsWith("skills/"))) warnings.push("skills/ 没进包，内置技能库会缺文件");

const result = {
  ok: errors.length === 0,
  filename: pkg?.filename,
  entries: pkg?.entryCount ?? files.length,
  unpackedSize: pkg?.unpackedSize,
  errors,
  warnings,
};

if (JSON_OUT) {
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
} else {
  console.log("=== 打包体检 / pack sanity ===");
  console.log(`  产物 / tarball : ${result.filename}`);
  console.log(`  条目 / entries : ${result.entries}`);
  console.log(`  解包大小       : ${(Number(result.unpackedSize || 0) / 1024 / 1024).toFixed(2)} MiB`);
  for (const w of warnings) console.log(`  ⚠ ${w}`);
  for (const e of errors) console.log(`  ✗ ${e}`);
  console.log(`\n${result.ok ? "OK" : "FAIL"} entries=${result.entries} errors=${errors.length}`);
}
process.exit(result.ok ? 0 : 1);
