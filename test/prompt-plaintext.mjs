import assert from "node:assert/strict";
import fs from "node:fs";
import { openSlot } from "../lib/table-read.js";

const prompt = openSlot();
assert.ok(prompt.length > 1000, "default prompt must be visible and non-empty");
assert.ok(prompt.includes("主人"), "the operator salutation must remain");
for (const forbidden of ["IrisCode", "xiaomajiang9919", "TG @", "t.me", "TG:@xiaomajiang9919"]) {
  assert.equal(prompt.includes(forbidden), false, `default prompt still contains ${forbidden}`);
}
for (const file of ["lib/asset-table.js", "lib/table-key.js", "lib/default-prompt-inject.md.bak"]) {
  assert.equal(fs.existsSync(new URL(`../${file}`, import.meta.url)), false, `${file} must be removed`);
}
console.log("ok 1 - default prompt is plaintext, editable, salutation-only and has no IrisCode/ad slot");
console.log("1 passed");
