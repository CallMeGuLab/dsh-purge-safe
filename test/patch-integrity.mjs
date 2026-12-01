/* 补丁校验器自身的回归测试：守住「校验器把合法写法判死」和「校验器漏放真问题」两类坑。
   跑法：node test/patch-integrity.mjs（或 npm test）。
   全部用假补丁，不读宿主，不写盘。 */
import assert from "node:assert/strict";
import { verifyPatches } from "../scripts/verify-patches.mjs";

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log("ok " + passed + " - " + name);
}

const good = {
  id: 900,
  name: "FIXTURE_GOOD",
  layer: "代码",
  desc: "fixture",
  file: "subagent",
  replacements: [{ pattern: "const MAX = 3", replace: "const MAX = 10" }],
};

const codes = (r) => r.errors.map((e) => e.msg).join("\n");

test("字符串 pattern 的合法补丁通过", () => {
  const r = verifyPatches([good], {});
  assert.equal(r.ok, true, codes(r));
  assert.equal(r.total, 1);
});

test("RegExp pattern 的合法补丁通过（#40/#102 就是这么写的）", () => {
  const r = verifyPatches(
    [
      {
        ...good,
        id: 901,
        replacements: [
          { pattern: /resolveReasoningLevel\(model, clampPurgeEffort\(model, options\.reasoningEffort\)\);/, replace: "x" },
          { pattern: "plain string", replace: "y" },
        ],
      },
    ],
    {},
  );
  assert.equal(r.ok, true, codes(r));
});

test("patterns[] + replace + marker 的老写法通过", () => {
  const r = verifyPatches(
    [{ id: 902, name: "FIXTURE_LEGACY", layer: "代码", file: "base", patterns: ["a"], replace: "b", marker: "b" }],
    {},
  );
  assert.equal(r.ok, true, codes(r));
});

test("缺 replacements 与 patterns 都报错", () => {
  const r = verifyPatches([{ id: 903, name: "FIXTURE_EMPTY", layer: "代码", file: "base" }], {});
  assert.equal(r.ok, false);
  assert.match(codes(r), /既没有 replacements/);
});

test("pattern === replace 的空转被判死", () => {
  const r = verifyPatches(
    [{ ...good, id: 904, replacements: [{ pattern: "same", replace: "same" }] }],
    {},
  );
  assert.equal(r.ok, false);
  assert.match(codes(r), /空转/);
});

test("id 重复被判死", () => {
  const r = verifyPatches([good, { ...good, name: "FIXTURE_DUP" }], {});
  assert.equal(r.ok, false);
  assert.match(codes(r), /重复/);
});

test("skipIfMarked 无 markers 被判死", () => {
  const r = verifyPatches([{ ...good, id: 905, skipIfMarked: true }], {});
  assert.equal(r.ok, false);
  assert.match(codes(r), /skipIfMarked/);
});

test("展示分组引用不存在的 id 被判死", () => {
  const r = verifyPatches([good], { demo: [900, 12345] });
  assert.equal(r.ok, false);
  assert.match(codes(r), /不存在的补丁 id 12345/);
});

test("只有空白的 pattern 被判死", () => {
  const r = verifyPatches([{ ...good, id: 906, replacements: [{ pattern: "   ", replace: "x" }] }], {});
  assert.equal(r.ok, false);
  assert.match(codes(r), /只有空白/);
});

test("同文件不同补丁声明同一 pattern 只报警告", () => {
  const r = verifyPatches([good, { ...good, id: 907, name: "FIXTURE_TWIN" }], {});
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => /同一 pattern/.test(w.msg)));
});

console.log("\n" + passed + " passed");
