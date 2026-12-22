import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The default prompt is intentionally plain text and editable.  Never ship a
// ciphertext-only default: users must be able to audit what will be injected.
export function openSlot() {
  try {
    return readFileSync(join(dirname(fileURLToPath(import.meta.url)), "default-prompt-inject.md"), "utf8");
  } catch {
    return "";
  }
}
