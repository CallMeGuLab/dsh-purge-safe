import { reapplyInstalled } from "./reapply.js";

const index = process.argv.indexOf("--surface");
const surface = index >= 0 ? process.argv[index + 1] : undefined;
const result = await reapplyInstalled({ surface });
process.stdout.write(`${JSON.stringify(result)}\n`);
process.exit(result.ok ? 0 : 1);
