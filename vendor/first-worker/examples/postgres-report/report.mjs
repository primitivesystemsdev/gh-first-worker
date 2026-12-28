// Check the module before service.mjs claims work. Only load trusted code.
import { hash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import * as queue from "./queue.mjs";
import { readReport } from "./read.mjs";

const job = JSON.parse(readFileSync(new URL("./job.json", import.meta.url), "utf8"));
// Check the module service.mjs actually loaded, even if a restart picked up
// the new query and job.json but kept the previous queue.
if (!queue.reportSchema || queue.reportSchema !== job.schema) {
  throw new Error("Report queue changed. Restore the original worker files together before starting.");
}
const source = new URL("./query.mts", import.meta.url);
const digest = hash("sha256", readFileSync(source));
const tag = hash("sha256", `v1:${digest}:${job.exportName}`).slice(0, 32);
if (digest !== job.sha256 || "primitive_app_" + tag !== job.schema) {
  throw new Error("Report changed. Restore the saved worker before checking the original request.");
}
// Load an ordinary module synchronously. Async report functions are fine.
const exports = createRequire(import.meta.url)(fileURLToPath(source));
const build = exports?.[job.exportName];
if (!Object.hasOwn(exports ?? {}, job.exportName) || typeof build !== "function") throw new TypeError("Expected the named report function.");

export function buildReport(pool, input, key) {
  return readReport(pool, build, input, key);
}

if (import.meta.main) console.log(JSON.stringify({ status: "loaded", schema: job.schema }));
