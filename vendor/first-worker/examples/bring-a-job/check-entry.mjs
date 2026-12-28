// Optional check for the single-file copy made by stage.mjs. Link, never evaluate.
// No worker process, queue, app package settings or imported files are needed.
import { isUtf8 } from "node:buffer";
import { hash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { isBuiltin, stripTypeScriptTypes } from "node:module";
import * as vm from "node:vm";
import { workerRuntimeError } from "../check-job-input.mjs";
import { describeJob } from "../function-worker.mjs";

const usage = `From the app root with Node 24.24+ on 24.x or 26.15.1+ on 26.x:
  node --experimental-vm-modules /path/to/check-entry.mjs [./src/report.ts#buildReport | --name LABEL]

Omit the argument to check the entry recorded in first-job/job.json.
For first-job-v2/job.json, use --name v2 instead of an entry path.
Use the experimental flag for this optional check only. In a CommonJS app,
use .mts for a new TypeScript module with ESM exports.
This links the selected export as ESM without running it or resolving imports.
It cannot check dynamic import(), require(), runtime behavior or whether the export is callable.`;

function kind({ specifier }) {
  if (specifier.startsWith("./") || specifier.startsWith("../")) return "relative file";
  if (isBuiltin(specifier)) return "Node built-in";
  if (specifier.startsWith("/") || specifier.includes(":")) return "absolute path or URL";
  return "package or alias";
}

// Return fixed advice if the entry cannot link on its own. Never echo its source or specifiers.
function linkProblem(bytes, name) {
  let message = "Use valid UTF-8 and TypeScript that Node can strip and parse as ESM.";
  try {
    if (!isUtf8(bytes)) return message;
    const entry = new vm.SourceTextModule(stripTypeScriptTypes(bytes.toString("utf8")));
    if (entry.moduleRequests.length) {
      const kinds = [...new Set(entry.moduleRequests.map(kind))];
      return "Runtime import or re-export (" + kinds.join(", ") + "). The trial expects a self-contained entry. " +
        "Use import type or export type for types alone. For runtime code, isolate the calculation in one file.";
    }

    // Match the generated adapter. The caller checked the export identifier.
    message = "The selected export could not link. Check the spelling and choose an exported value.";
    const adapter = new vm.SourceTextModule(`import { ${name} as calculate } from "./calculation.ts";`);
    entry.linkRequests([]);
    adapter.linkRequests([entry]);
    adapter.instantiate();
  } catch {
    return message;
  }
}

function check(spec, directory = "first-job") {
  const config = `${directory}/job.json`;
  let message = `Check the original ${config} in this app. Keep the worker directory and label unchanged.`;
  try {
    let binding;
    if (spec === undefined) {
      if (!lstatSync(directory).isDirectory() || !lstatSync(config).isFile()) throw Error();
      binding = JSON.parse(readFileSync(config, "utf8"));
      if (typeof binding?.spec !== "string" || typeof binding.sha256 !== "string") throw Error();
      if (binding.state !== undefined && (binding.state !== "separate" || binding.queue !== directory)) throw Error();
      spec = binding.spec;
    }

    message = "Use the original ./path/to/file.ts#exportName in this app. Avoid symbolic links.";
    const { sha256 } = describeJob(process.cwd(), spec);
    const [file, name] = spec.split("#");
    message = "Staging copies one .ts or .mts file. Keep this .mjs worker local.";
    if (!/\.m?ts$/.test(file)) throw Error();
    message = `The entry differs from ${config}. Keep the original queue and check a new trial separately.`;
    const bytes = readFileSync(file);
    if ((binding && binding.sha256 !== sha256) || hash("sha256", bytes) !== sha256) throw Error();

    const problem = linkProblem(bytes, name);
    if (problem) {
      message = problem;
      throw Error();
    }
    console.log("Static ESM link passed. Source SHA-256 " + sha256);
    if (binding) console.log(`Checked ${config} without opening the queue.`);
    console.log("Confirm the export is callable. Review dynamic import(), require() and side effects before running anything.");
  } catch {
    console.error(message);
    process.exitCode = 1;
  }
}

const args = process.argv.slice(2);
const named = args.length === 2 && args[0] === "--name" && /^[a-z0-9][a-z0-9-]{0,31}$/.test(args[1]);
// Internal to stage.mjs, which pipes the bytes it already verified. Its advice goes to
// stdout, apart from any Node warnings on stderr.
const piped = args.length === 2 && args[0] === "--stdin" && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(args[1]);
const runtimeError = workerRuntimeError();
if (args.length === 1 && args[0] === "--help") {
  console.log(usage);
} else if (!named && !piped && (args.length > 1 || args[0]?.startsWith("-") || args[0] === "")) {
  console.error(usage);
  process.exitCode = 2;
} else if (runtimeError || typeof vm.SourceTextModule !== "function") {
  console.error(runtimeError ?? "Add --experimental-vm-modules before the check-entry.mjs path.");
  process.exitCode = 2;
} else if (piped) {
  const problem = linkProblem(readFileSync(0), args[1]);
  if (problem) {
    console.log(problem);
    process.exitCode = 1;
  }
} else {
  if (named) check(undefined, "first-job-" + args[1]);
  else check(args[0]);
}
