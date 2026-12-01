#!/usr/bin/env node
/**
 * 补丁完整性校验（CI 与本地通用，零依赖）。
 *
 * 校验范围：
 *   1. 结构：id / name / layer 必填，id 为正整数且全局唯一；
 *   2. 两种补丁写法都接受：
 *        A. replacements: [{ pattern, replace }]
 *        B. patterns: [ "..." ] + replace + marker/markers
 *      pattern 可以是字符串原文，也可以是 RegExp（自匹配型替换）；
 *   3. pattern 非空、非纯空白，且字符串 pattern !== replace（否则每次 apply 都写一次，永不收敛）；
 *   4. 同一补丁内 pattern 不得重复（自匹配会互相干扰）；
 *   5. skipIfMarked 必须有 markers，否则重复应用守卫形同虚设；
 *   6. file / files 必须是非空字符串或字符串数组；
 *   7. surfaces 若存在必须是字符串数组；
 *   8. PATCH_DISPLAY_GROUPS 里引用的 id 必须真的存在（改名/删补丁后最容易漏的地方）。
 *
 * 用法：
 *   node scripts/verify-patches.mjs             # 人读报告
 *   node scripts/verify-patches.mjs --json      # 机器可读
 *   node scripts/verify-patches.mjs --strict    # warning 也算失败
 *   node scripts/verify-patches.mjs --quiet     # 只输出结论行
 *
 * 也可以作为库用（test/patch-integrity.mjs 就是这么测的）：
 *   import { verifyPatches } from "../scripts/verify-patches.mjs";
 *   const { ok, errors } = verifyPatches(FIXTURES);
 */
import { pathToFileURL } from "node:url";
import { ALL_PATCHES, PATCH_DISPLAY_GROUPS } from "../lib/core.js";

const KNOWN_LAYERS = new Set(["提示词", "代码", "工具"]);
// 兼容层用「0.1.5 兼容」「0.2.0 兼容」这种写法，属于既有约定。
const COMPAT_LAYER = /^\d+\.\d+\.\d+\s*兼容$/;

/** 兼容 replacements[] 与 patterns[]+replace 两种写法。 */
function normalizedReplacements(p) {
  if (Array.isArray(p.replacements)) return p.replacements;
  if (Array.isArray(p.patterns)) {
    return p.patterns.map((pattern) => ({ pattern, replace: p.replace }));
  }
  return null;
}

function fileKeys(p) {
  const raw = p.file ?? p.files;
  if (raw == null) return [];
  return Array.isArray(raw) ? raw : [raw];
}

/**
 * 纯函数校验：给一组补丁与分组，返回 { ok, errors, warnings, total, layers, ids }。
 * 不读写磁盘、不依赖宿主，所以可以拿假补丁直接测规则本身。
 */
export function verifyPatches(patches, groups = {}) {
  const errors = [];
  const warnings = [];
  const err = (id, msg) => errors.push({ id, msg });
  const warn = (id, msg) => warnings.push({ id, msg });

  const seenIds = new Map();
  const seenPatterns = new Map(); // `${fileKey}::${patternSource}` -> id[]

  for (const p of patches) {
    const tag = `#${p?.id ?? "?"} ${p?.name ?? "(no name)"}`;

    if (!Number.isInteger(p?.id) || p.id <= 0) err(tag, "id 必须是正整数");
    else if (seenIds.has(p.id)) err(tag, `id 与 ${seenIds.get(p.id)} 重复`);
    else seenIds.set(p.id, tag);

    if (typeof p?.name !== "string" || !p.name.trim()) err(tag, "name 缺失");
    else if (!/^[A-Z0-9][A-Z0-9_]*$/.test(p.name)) warn(tag, `name 不是 UPPER_SNAKE：${p.name}`);

    if (typeof p?.layer !== "string" || !p.layer.trim()) err(tag, "layer 缺失");
    else if (!KNOWN_LAYERS.has(p.layer) && !COMPAT_LAYER.test(p.layer)) {
      warn(tag, `layer 不在常用集合内：${p.layer}`);
    }

    const keys = fileKeys(p);
    if (keys.length === 0) err(tag, "file / files 缺失");
    for (const k of keys) {
      if (typeof k !== "string" || !k.trim()) err(tag, `file key 非法：${JSON.stringify(k)}`);
    }

    if (p?.surfaces != null) {
      const s = p.surfaces;
      if (!Array.isArray(s) || s.some((x) => typeof x !== "string" || !x.trim())) {
        err(tag, "surfaces 必须是字符串数组");
      }
    }

    const reps = normalizedReplacements(p);
    if (!reps || reps.length === 0) {
      err(tag, "既没有 replacements[]，也没有 patterns[] + replace");
      continue;
    }
    if (Array.isArray(p.patterns) && typeof p.replace !== "string") {
      err(tag, "patterns[] 写法缺少 replace 字符串");
    }

    const localPatterns = new Set();
    reps.forEach((r, i) => {
      const pattern = r?.pattern;
      const replace = r?.replace;
      const isRe = pattern instanceof RegExp;

      if (isRe) {
        if (!pattern.source) err(tag, `replacements[${i}].pattern 是空正则`);
      } else if (typeof pattern !== "string" || !pattern.length) {
        err(tag, `replacements[${i}].pattern 既不是字符串也不是正则`);
        return;
      } else if (!pattern.trim()) {
        err(tag, `replacements[${i}].pattern 只有空白`);
      }

      if (typeof replace !== "string") {
        err(tag, `replacements[${i}].replace 非字符串`);
        return;
      }
      if (!isRe && pattern === replace) err(tag, `replacements[${i}] pattern === replace（空转）`);

      const sigKey = isRe ? `re:${pattern.source}:${pattern.flags}` : pattern;
      if (localPatterns.has(sigKey)) warn(tag, `replacements[${i}] pattern 与同补丁内其它项重复`);
      localPatterns.add(sigKey);

      const keyList = keys.length ? keys : ["(none)"];
      for (const k of keyList) {
        const sig = `${k}::${isRe ? pattern.source : pattern}`;
        if (!seenPatterns.has(sig)) seenPatterns.set(sig, []);
        seenPatterns.get(sig).push(p.id);
      }
    });

    if (p?.skipIfMarked) {
      const markers = p.markers ?? (p.marker ? [p.marker] : null);
      if (!markers || !Array.isArray(markers) || markers.length === 0) {
        err(tag, "skipIfMarked 但没有 markers，重复应用守卫无效");
      }
    }
    const markers = p?.markers ?? (p?.marker ? [p.marker] : null);
    if (markers && (!Array.isArray(markers) || markers.some((m) => typeof m !== "string" || !m.trim()))) {
      err(tag, "markers 必须是字符串数组");
    }
  }

  // 同一个文件上被两个补丁声明同一段原文：谁先命中谁生效，容易出现"只有一个生效"的假象。
  for (const [sig, ids] of seenPatterns) {
    const uniq = [...new Set(ids)];
    if (uniq.length > 1) {
      const [fileKey, pattern] = sig.split("::");
      warn(
        `#${uniq.join("/#")}`,
        `文件 ${fileKey} 上同一 pattern 被多个补丁声明：${String(pattern).slice(0, 48)}…`,
      );
    }
  }

  // 展示分组里引用的 id 必须存在。
  for (const [group, ids] of Object.entries(groups || {})) {
    for (const id of ids) {
      if (!seenIds.has(id)) err(`group:${group}`, `PATCH_DISPLAY_GROUPS 引用了不存在的补丁 id ${id}`);
    }
  }

  const byLayer = new Map();
  for (const p of patches) byLayer.set(p.layer, (byLayer.get(p.layer) || 0) + 1);
  const ids = patches.map((p) => p.id).sort((a, b) => a - b);

  return {
    ok: errors.length === 0,
    total: patches.length,
    layers: Object.fromEntries(byLayer),
    ids,
    errors,
    warnings,
  };
}

function main() {
  const args = new Set(process.argv.slice(2));
  const JSON_OUT = args.has("--json");
  const STRICT = args.has("--strict");
  const QUIET = args.has("--quiet");

  const summary = verifyPatches(ALL_PATCHES, PATCH_DISPLAY_GROUPS);
  const ok = summary.ok && (!STRICT || summary.warnings.length === 0);

  if (JSON_OUT) {
    process.stdout.write(JSON.stringify({ ...summary, ok }, null, 2) + "\n");
  } else if (!QUIET) {
    console.log("=== 补丁完整性校验 / patch integrity ===");
    console.log(`  补丁数 / patches : ${summary.total}`);
    console.log(
      `  分层 / layers    : ${Object.entries(summary.layers).map(([k, v]) => `${k}=${v}`).join("  ")}`,
    );
    console.log(`  id 区间          : ${summary.ids[0]} … ${summary.ids[summary.ids.length - 1]}`);
    if (summary.warnings.length) {
      console.log(`\n  ⚠ warning ${summary.warnings.length}`);
      for (const w of summary.warnings.slice(0, 40)) console.log(`    ${w.id}: ${w.msg}`);
      if (summary.warnings.length > 40) console.log(`    … 还有 ${summary.warnings.length - 40} 条`);
    }
    if (summary.errors.length) {
      console.log(`\n  ✗ error ${summary.errors.length}`);
      for (const e of summary.errors.slice(0, 40)) console.log(`    ${e.id}: ${e.msg}`);
      if (summary.errors.length > 40) console.log(`    … 还有 ${summary.errors.length - 40} 条`);
    }
    console.log(
      `\n${ok ? "OK" : "FAIL"} patches=${summary.total} errors=${summary.errors.length} warnings=${summary.warnings.length}` +
        (STRICT ? " (strict)" : ""),
    );
  } else {
    console.log(`${ok ? "OK" : "FAIL"} errors=${summary.errors.length} warnings=${summary.warnings.length}`);
  }

  process.exit(ok ? 0 : 1);
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) main();
