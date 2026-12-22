import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Kept as a verification command for existing build pipelines.  The default
// prompt is no longer generated or encrypted; it lives in a visible markdown
// file and is shipped as-is.
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const prompt = path.join(root, "lib", "default-prompt-inject.md");
if (!fs.existsSync(prompt)) throw new Error(`missing plaintext default prompt: ${prompt}`);
const text = fs.readFileSync(prompt, "utf8");
if (!text.trim()) throw new Error("default prompt is empty");
for (const forbidden of ["IrisCode", "xiaomajiang9919", "TG @"]) {
  if (text.includes(forbidden)) throw new Error(`default prompt contains forbidden marker: ${forbidden}`);
}
process.stdout.write(`plaintext default prompt verified: ${path.relative(root, prompt)} chars=${text.length}\n`);
