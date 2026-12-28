// Run from a trusted app with a completed synthetic request.
import { spawnSync } from "node:child_process";
import { hash } from "node:crypto";
import {
  closeSync, constants, fstatSync, lstatSync, mkdirSync, opendirSync, openSync, readFileSync, readSync, writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { readSample } from "./sample.mjs";
import { toStagedInput } from "../check-job-input.mjs";
import { describeJob } from "../function-worker.mjs";

// These are trial limits, not a guess at the application's business rules.
const number = { type: "number", minimum: -1_000_000_000, maximum: 1_000_000_000 };
const within = n => typeof n === "number" && n >= number.minimum && n <= number.maximum;
function scalar(value, access) {
  if (typeof value === "boolean") return [{ type: "boolean" }, `typeof ${access} === "boolean"`];
  // Match the hosted validator, which counts UTF-16 code units.
  if (typeof value === "string" && value && value.length <= 100) {
    return [{ type: "string", minLength: 1, maxLength: 100 },
      `typeof ${access} === "string" && ${access}.length > 0 && ${access}.length <= 100`];
  }
  if (within(value)) return [number, `inRange(${access})`];
  throw new Error();
}

function shape(sample, row, describe) {
  if (!sample || typeof sample !== "object" || Array.isArray(sample)) throw new Error();
  const keys = Object.keys(sample);
  if (!keys.length || keys.length > 16) throw new Error();
  const properties = {};
  const checks = [];
  for (const key of keys) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(key)) throw new Error();
    const [schema, test] = describe(sample[key], `${row}.${key}`);
    properties[key] = schema;
    checks.push(`Object.hasOwn(${row}, "${key}") && ${test}`);
  }
  return { schema: { type: "object", properties, required: keys, additionalProperties: false }, checks };
}

// Use the same flat record for a single field (e.g. a date range) or a list item.
function recordCheck({ schema, checks }) {
  return `item !== null && typeof item === "object" && !Array.isArray(item) &&
            Object.keys(item).length === ${schema.required.length} &&
            ${checks.join(" &&\n            ")}`;
}

function field(value, access) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = shape(value, "item", scalar);
    return [record.schema,
      `((item: Record<string, unknown>) => ${recordCheck(record)})(${access} as Record<string, unknown>)`];
  }
  if (!Array.isArray(value)) return scalar(value, access);
  if (!value.length || value.length > 1000) throw new Error();
  let items = number;
  let predicate = "inRange";
  if (typeof value[0] === "string" || typeof value[0] === "boolean") {
    const [schema, test] = scalar(value[0], "item");
    for (const item of value.slice(1)) {
      if (scalar(item, "item")[0].type !== schema.type) throw new Error();
    }
    items = schema;
    predicate = `item => ${test}`;
  } else if (!value.every(within)) {
    // Check each record, including its scalar limits. Field order can differ.
    const first = shape(value[0], "item", scalar);
    items = first.schema;
    for (const item of value.slice(1)) {
      const { schema } = shape(item, "item", scalar);
      if (schema.required.length !== items.required.length || items.required.some(key =>
        !Object.hasOwn(schema.properties, key) || schema.properties[key].type !== items.properties[key].type)) throw new Error();
    }
    predicate = `item => ${recordCheck(first)}`;
  }
  return [{ type: "array", items, minItems: 1, maxItems: 1000 },
    `Array.isArray(${access}) && ${access}.length > 0 && ${access}.length <= 1000 && [...${access}].every(${predicate})`];
}

function adapt(name, fn, sample, timeoutSeconds, inputEnvelope) {
  const { schema: inputSchema, checks } = shape(sample, "row", field);
  const manifest = { name, timeoutSeconds, maxAttempts: 1, inputSchema };
  const bounds = checks.some(test => test.includes("inRange"))
    ? `const inRange = (n: unknown) => typeof n === "number" && n >= ${number.minimum} && n <= ${number.maximum};\n` : "";
  const parameter = "Parameters<typeof calculate>[0]";
  const entry = `import { ${fn} as calculate } from "./calculation.ts";

type Input = ${inputEnvelope ? `{ items: ${parameter} }` : parameter};
${bounds}
export default {
  name: "${name}", timeoutSeconds: ${timeoutSeconds}, maxAttempts: 1,
  input: {
    parse(value: unknown): Input {
      const row = value as Record<string, unknown>;
      if (!row || typeof row !== "object" || Array.isArray(row) || Object.keys(row).length !== ${inputSchema.required.length} ||
          !(${checks.join(") ||\n          !(")})) {
        throw new Error("Invalid calculation input");
      }
      return value as Input;
    },
  },
  async run(input: Input) { return calculate(${inputEnvelope ? "input.items" : "input"}); },
};
`;
  return { entry, manifest };
}

// Stop listing once there is one entry too many.
function hasExactly(directory, expected) {
  const folder = opendirSync(directory);
  try {
    const found = [];
    let entry;
    while (found.length <= expected.length && (entry = folder.readSync())) found.push(entry.name);
    return found.length === expected.length && expected.every(name => found.includes(name));
  } finally {
    folder.closeSync();
  }
}

// Read at most one byte more than expected. Refuse a link or pipe swapped in after the type check.
function sameBytes(path, expected) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = fstatSync(fd);
    if (!info.isFile()) throw new Error();
    if (info.size !== expected.length) return false;
    const found = Buffer.alloc(expected.length + 1);
    let size = 0;
    let count;
    while (size < found.length && (count = readSync(fd, found, size, found.length - size, null))) size += count;
    return found.subarray(0, size).equals(expected);
  } finally {
    closeSync(fd);
  }
}

// Return a message for the first structural problem, or for all files that differ.
// Never print an unexpected filename or any file contents.
function stageProblem(output, files) {
  const root = resolve(output); // Drop a trailing slash, which would make lstat follow a link.
  // Resolving a missing directory or a link followed by ".." can select a different review.
  const inspect = path => lstatSync(path, { bigint: true, throwIfNoEntry: false });
  const requested = inspect(output);
  const directory = inspect(root);
  if (!requested?.isDirectory() || !directory?.isDirectory()) {
    return "The review directory is missing, a link or not a directory. Check the path. Nothing was created.";
  }
  if (requested.dev !== directory.dev || requested.ino !== directory.ino) {
    return "No match. The path selects a different directory after resolving '..'. Use a direct path to the original review.";
  }
  const paths = files.map(([file]) => file);
  const jobs = paths.filter(file => file.startsWith("jobs/")).map(file => file.slice(5));
  const top = ["jobs", ...paths.filter(file => !file.startsWith("jobs/"))];
  const partial = (where, names) => `No match. ${where} has partial or extra files. It must hold only ${names.join(", ")}. ` +
    "Check JOB_NAME or try another review directory.";
  if (!hasExactly(root, top)) return partial("The review directory", top);
  if (!inspect(join(root, "jobs"))?.isDirectory()) return "No match. jobs is a link or not a directory. No staged file was read.";
  if (!hasExactly(join(root, "jobs"), jobs)) return partial("jobs/", jobs);
  for (const file of paths) {
    if (!lstatSync(join(root, file)).isFile()) return `No match. ${file} is a link or not a regular file. No staged file was read.`;
  }

  const differs = files.filter(([file, data]) => !sameBytes(join(root, file), Buffer.from(data))).map(([file]) => file);
  if (!differs.length) return;
  let hint = "The three job files match. comparison.json has a different input or result hash, or was edited. " +
    "Check the request ID and original sample, or try another review directory.";
  if (!differs.includes("comparison.json")) {
    hint = "comparison.json matches the selected job, so the listed files may have been edited after staging.";
  } else if (differs.includes("jobs/calculation.ts")) {
    hint = "The calculation source differs. Check --name or try another review directory.";
  } else if (differs.some(file => file.startsWith("jobs/"))) {
    hint = "The calculation source matches, but its wrapper or manifest differs. " +
      "Check --timeout-seconds, --name and the sample, or try another review directory.";
  }
  return ["No match. These files differ from the expected contents for this request.", ...differs.map(file => "- " + file), hint].join("\n");
}

const args = process.argv.slice(2);
const checking = args[0] === "--check-stage";
if (checking) args.shift();
let step = `Use node stage.mjs ${checking ? "--check-stage COMPLETED_ID JOB_NAME DIRECTORY" : "COMPLETED_ID JOB_NAME NEW_DIRECTORY"} [--name LABEL] [--timeout-seconds N] < sample.json. N is a whole number from 30 to 3600.`;
try {
  const [id, name, output, ...options] = args;
  if (!id || !name || !output) throw new Error();
  let directory = "first-job";
  if (options[0] === "--name") {
    if (options.length < 2 || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(options[1])) throw new Error();
    directory += "-" + options[1];
    options.splice(0, 2);
  }
  const [flag, seconds = "30"] = options;
  const timeoutSeconds = Number(seconds);
  if (options.length && !(options.length === 2 && flag === "--timeout-seconds")) throw new Error();
  if (!/^[1-9][0-9]{1,3}$/.test(seconds) || timeoutSeconds < 30 || timeoutSeconds > 3600) throw new Error();
  if (process.stdin.isTTY || !/^[a-z][a-z0-9-]{0,30}$/.test(name) || name === "calculation" ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id) || output.startsWith("-")) throw new Error();

  // Check the selected worker before running confirm, including direct stage.mjs calls.
  step = `Run ${checking ? "--check-stage" : "--stage-job"} from your trusted app root with its original ${directory} directory and regular worker files.`;
  if (!lstatSync(directory).isDirectory() ||
      !["job.json", "worker.mjs", "check-job-input.mjs"].every(file => lstatSync(join(directory, file)).isFile())) {
    throw new Error();
  }

  step = "Use at most 256 KiB of synthetic JSON. Check the original bytes with --check-input.";
  const { bytes: input, value } = await readSample();
  step = "Use a JSON object or a list of numbers, short strings, booleans or flat records.";
  const inputEnvelope = Array.isArray(value) ? "items" : undefined;
  const sample = toStagedInput(value, inputEnvelope);
  // The SDK sends compact JSON, and its input wrapper counts toward the hosted limit.
  step = "The sample and its request wrapper exceed the hosted 256 KiB limit. Try a smaller sample.";
  if (Buffer.byteLength(JSON.stringify({ input: sample })) > 262144) throw new Error();

  step = `Confirm a completed request in ${directory}/ with the identical input bytes and job definition.`;
  if (checking) step += " The review directory was not checked. Use --name LABEL to select a different worker.";
  const read = spawnSync(process.execPath, [join(directory, "worker.mjs"), "confirm", id],
    { env: {}, input, encoding: "utf8", timeout: 10_000, maxBuffer: 16384 });
  if (read.status !== 0) throw new Error();
  const receipt = JSON.parse(read.stdout);
  if (receipt.id !== id || receipt.status !== "succeeded" || !/^[0-9a-f]{64}$/.test(receipt.sha256)) throw new Error();

  step = "Missing or invalid result size. Run a fresh sample with a current worker in a separate app.";
  if (!Number.isSafeInteger(receipt.bytes) || receipt.bytes < 1) throw new Error();
  step = "The saved JSON result exceeds the hosted 64 KiB limit. Try a smaller sample.";
  if (receipt.bytes > 65536) throw new Error();

  step = "Restore the original single-file .ts or .mts calculation and its job.json.";
  const binding = JSON.parse(readFileSync(join(directory, "job.json"), "utf8"));
  const { spec, sha256 } = describeJob(process.cwd(), binding.spec);
  const [file, fn] = spec.split("#");
  const code = readFileSync(file);
  // The staged package is ESM, so .mts source keeps its meaning as calculation.ts.
  if (!/\.m?ts$/.test(file) || sha256 !== binding.sha256 || hash("sha256", code) !== sha256) throw new Error();

  // Link the verified bytes without running them. The child keeps the experimental VM flag
  // out of direct stage.mjs calls. --check-stage skips this so older copies can still match.
  if (!checking) {
    step = "Could not check the entry for runtime imports. Keep check-entry.mjs beside stage.mjs. No review directory was created.";
    const link = spawnSync(process.execPath,
      ["--experimental-vm-modules", join(import.meta.dirname, "check-entry.mjs"), "--stdin", fn],
      { env: {}, input: code, encoding: "utf8", timeout: 10_000, maxBuffer: 16384, stdio: ["pipe", "pipe", "ignore"] });
    if (link.status === 1 && link.stdout) {
      const setup = "--init --from FILE#EXPORT --name LABEL" + (binding.state === "separate" ? " --separate-state" : "");
      step = `${link.stdout.trim()}
No review directory was created. Keep ${directory}/ and its original code for local work.
To stage, extract a self-contained calculation into a new .ts or .mts file. Set up a separate worker
with ${setup} and an unused label, then finish a new request there.`;
    }
    if (link.status !== 0) throw new Error();
  }

  step = "Use numbers, short strings or booleans. A field can also hold a flat record of 1–16 such values or a list of 1–1,000 matching values or records.";
  const { entry, manifest } = adapt(name, fn, sample, timeoutSeconds, inputEnvelope);
  const settings = JSON.stringify(manifest, null, 2) + "\n";
  step = "Reduce the number or length of field names to keep the manifest within 64 KiB.";
  if (Buffer.byteLength(settings) > 65536) throw new Error();
  // Staging writes these files in order. Checking compares the same bytes.
  const files = [
    ["package.json", '{"private":true,"type":"module"}\n'],
    ["jobs/calculation.ts", code],
    ["jobs/" + name + ".ts", entry],
    ["jobs/" + name + ".json", settings],
    ["comparison.json", JSON.stringify({
      name, entrySha256: hash("sha256", entry), manifestSha256: hash("sha256", settings),
      inputEnvelope, sourceSha256: sha256, inputSha256: hash("sha256", input), resultSha256: receipt.sha256,
    }) + "\n"],
  ];
  if (checking) {
    step = "Could not finish reading the review directory. Check its permissions and stop anything that is changing it.";
    const problem = stageProblem(output, files);
    if (problem) {
      step = problem;
      throw new Error();
    }
    console.log(`Match. All ${files.length} files have the expected contents for ${name} from ${directory}/.
This proves matching contents only. It cannot show which request or staging run created the directory.
Imports were not checked. Look for missing files before comparing an older copy.
No staged code ran.`);
  } else {
    step = "Choose an unused output path in a private directory. Stop on a partial write.";
    mkdirSync(output, { mode: 0o700 });
    mkdirSync(join(output, "jobs"), { mode: 0o700 });
    for (const [file, data] of files) writeFileSync(join(output, file), data, { flag: "wx", mode: 0o600 });
    console.log("Staged jobs/" + name + ".ts locally from " + directory + "/. Inspect all three job files before running them.");
    if (inputEnvelope) console.log("Keep the original array for --compare-job. The staged job accepts an object with that array in items.");
  }
} catch {
  console.error(step);
  process.exitCode = 1;
}
