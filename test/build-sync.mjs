/* 产物一致性回归测试：守住「源码 → client.js」不漂移。
   跑法：node test/build-sync.mjs（或 npm run check:build）。
   只读，不写盘。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildClient } from "../scripts/build-client.mjs";
import { ALL_PATCHES, patchReplacements } from "../lib/core.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log("ok " + passed + " - " + name);
}

const out = buildClient({ write: false });
const drillSrc = readFileSync(join(root, "lib/redteam/client.js"), "utf8");
const client = readFileSync(join(root, "client.js"), "utf8");

test("lib/redteam/client.js 已嵌入主题与样式，无需重建", () => {
  assert.equal(out.drill.source, out.drill.next, "lib/redteam/client.js 与嵌入标记不同步，跑 npm run build");
});

test("npm run build 生成的 client.js 与提交版字节一致", () => {
  assert.equal(out.client.before, out.client.after, "client.js 是生成物：改源码后跑 npm run build，不要手改产物");
});

test("报告页五节齐全（源码与产物都有四、五节）", () => {
  for (const [label, text] of [["lib/redteam/client.js", drillSrc], ["client.js", client]]) {
    for (const heading of ["一、资产归属证明", "二、得分汇总表", "三、得分点复现", "四、取得的数据", "五、交付前检查"]) {
      assert.ok(text.includes(heading), `${label} 缺报告段落：${heading}`);
    }
    assert.ok(text.includes("report.data_proofs"), `${label} 没有渲染 data_proofs`);
    assert.ok(text.includes("report.deliverable"), `${label} 没有渲染 deliverable`);
  }
});

test("补丁表两套模式都能被归一化，且替换点非空", () => {
  const legacy = ALL_PATCHES.filter((p) => !Array.isArray(p.replacements));
  assert.ok(legacy.length > 0, "旧式 patterns+replace 条目应仍被支持");
  for (const p of ALL_PATCHES) {
    const list = patchReplacements(p);
    assert.ok(Array.isArray(list) && list.length > 0, `补丁 #${p.id} 归一化后没有替换点`);
    for (const r of list) {
      assert.ok(r.pattern, `补丁 #${p.id} 有替换点缺 pattern`);
      assert.equal(typeof r.replace, "string", `补丁 #${p.id} 有替换点 replace 不是字符串`);
    }
  }
});

test("补丁 id 唯一", () => {
  const ids = ALL_PATCHES.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, "ALL_PATCHES 里有重复 id");
});

console.log(`\n${passed} passed`);
