// Compare saved offline CLI 0.2.0 output with staged files. Staged code is read, never imported.
import { hash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseJobInput, toStagedInput } from "../check-job-input.mjs";
import { trialAdvice, trialIssue } from "./sample.mjs";

class CheckError extends Error {}
const problems = [];
let failureCode = 1;
let confirmation = "";
const stop = message => { throw new CheckError(message); };
const expect = (ok, message) => { if (!ok) problems.push(message); };
const isHash = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const isSize = value => Number.isSafeInteger(value) && value > 0;

// Messages use fixed labels and checked names only, never record text or system errors.
function read(path, label) {
  try { return readFileSync(path); } catch { stop(`${label} is missing or unreadable.`); }
}
function parse(bytes, label) {
  try { return JSON.parse(bytes); } catch { stop(`${label} is not valid JSON. Save it again.`); }
}
function readStaged(stage, path) {
  let file = stage;
  let info;
  for (const part of path.split("/")) {
    file = join(file, part);
    try { info = lstatSync(file); } catch { stop(`${path} is missing or unreadable in the stage.`); }
    if (info.isSymbolicLink()) stop(`${path} uses a symbolic link. Replace it with a regular file or directory.`);
  }
  if (!info.isFile()) stop(`${path} is not a regular file.`);
  return read(file, path);
}

function parseTimeout(text) {
  const timeout = Number(text);
  if (!/^[1-9][0-9]{1,3}$/.test(text) || timeout < 30 || timeout > 3600) {
    failureCode = 2;
    stop("--timeout-seconds needs a whole number from 30 to 3600. Use digits only, with no leading zeros, sign, unit, exponent or spaces.");
  }
  return timeout;
}

function parseLimit(text) {
  const limit = Number(text);
  if (!/^(0|[1-9][0-9]*)$/.test(text) || !Number.isSafeInteger(limit)) {
    failureCode = 2;
    stop("--max-credit-micro-usd needs a nonnegative whole number of micro-USD, up to 9007199254740991. Use digits only, with no leading zeros, sign, unit, exponent or spaces.");
  }
  return limit;
}

function parseProject(text) {
  if (!/^prj_[a-f0-9]{32}$/.test(text)) {
    failureCode = 2;
    stop("--development-project needs a project ID made of prj_ followed by 32 lowercase hex characters.");
  }
  return text;
}

// Only the deploy preview is checked. Validate output may not name a project.
function checkTarget({ target, planId }, projectId) {
  expect(target?.baseUrl === "https://primitivesystems.dev", "PREVIEW_JSON must target https://primitivesystems.dev. Check the destination, then repeat deploy --dry-run.");
  expect(target?.environment === "development", "PREVIEW_JSON must target the development environment. Check the environment, then repeat deploy --dry-run.");
  expect(target?.projectId === projectId, "PREVIEW_JSON does not target the project passed to --development-project. Check the project, then repeat deploy --dry-run.");
  expect(typeof planId === "string" && /^plan_[a-f0-9]{32}$/.test(planId), "PREVIEW_JSON needs a planId made of plan_ followed by 32 lowercase hex characters. Save deploy --dry-run output again.");
  confirmation = "The saved preview targets the specified development project.\nOnly the saved target was checked. Nothing was authenticated or uploaded.";
}

// A deployment can cost nothing while each run still reserves credit.
function checkCredit(validate, preview, limit, timeout, requireRate) {
  const reserved = timeout + 60;
  const valid = [["VALIDATE_JSON", validate], ["PREVIEW_JSON", preview]].map(([label, estimate]) => {
    const ok = typeof estimate?.priceRevision === "string" && estimate.priceRevision.trim() !== "" &&
      estimate.reservedSeconds === reserved && isSize(estimate.maxCreditMicroUsd) && estimate.maxIncrementalMicroUsd === 0;
    expect(ok, `${label} needs an estimate with a priceRevision, reservedSeconds of ${reserved}, a positive whole maxCreditMicroUsd and maxIncrementalMicroUsd of 0. Save it again with CLI 0.2.0.`);
    return ok;
  });
  if (!valid.every(Boolean)) return "";
  const { priceRevision, maxCreditMicroUsd } = validate;
  if (priceRevision !== preview.priceRevision || maxCreditMicroUsd !== preview.maxCreditMicroUsd) {
    expect(false, "The priceRevision or maxCreditMicroUsd differs between previews. Repeat both with CLI 0.2.0.");
    return "";
  }
  // Trial settings require the CLI 0.2.0 schedule even at the 30-second default.
  if (requireRate && (priceRevision !== "usage-usd-1" || maxCreditMicroUsd !== reserved * 100)) {
    expect(false, `A ${timeout}-second limit needs priceRevision usage-usd-1 and maxCreditMicroUsd of ${reserved * 100} in both previews. Repeat both with CLI 0.2.0. Stop if they still differ.`);
    return "";
  }
  if (maxCreditMicroUsd > limit) {
    expect(false, `One run reserves ${maxCreditMicroUsd} micro-USD. This exceeds --max-credit-micro-usd (${limit}). Review the job settings or stay local.`);
    return "";
  }
  const extended = timeout > 30
    ? `\nThe manifest and both previews show ${timeout} seconds and 1 attempt. The estimates match usage-usd-1 for CLI 0.2.0. Current pricing was not checked.` : "";
  return `${extended}\nThe saved estimates show no added deployment cost, but one run reserves ${reserved} seconds and up to ${maxCreditMicroUsd} micro-USD of credit.\nThat is within your limit of ${limit} micro-USD. This offline check did not contact an account, check a balance or approve a run.`;
}

function previewOptions([stage, validatePath, previewPath, ...extra]) {
  const timeoutText = extra[0] === "--timeout-seconds" ? extra.splice(0, 2)[1] : "30";
  const targeted = extra.length === 4 && extra[2] === "--development-project";
  const capped = (extra.length === 2 || targeted) && extra[0] === "--max-credit-micro-usd";
  if (!stage || !validatePath || !previewPath || timeoutText === undefined || (extra.length && !capped)) {
    stop("Use node check-preview.mjs STAGE_DIRECTORY VALIDATE_JSON PREVIEW_JSON [--timeout-seconds N] [--max-credit-micro-usd LIMIT [--development-project ID]]");
  }
  const timeout = parseTimeout(timeoutText);
  if (timeout > 30 && !capped) {
    failureCode = 2;
    stop("--timeout-seconds above 30 also requires --max-credit-micro-usd LIMIT after it.");
  }
  const limit = capped ? parseLimit(extra[1]) : null;
  const projectId = targeted ? parseProject(extra[3]) : null;
  return { stage, validatePath, previewPath, timeout, limit, projectId };
}

function trialOptions([scratch, records, input, flag, amount, mode, ...extra]) {
  if (!scratch || !records || !input || flag !== "--max-credit-micro-usd" || amount === undefined ||
    (mode !== undefined && mode !== "--terminal") || extra.length) {
    failureCode = 2;
    stop("Use --trial-settings SCRATCH RECORDS INPUT_FILE --max-credit-micro-usd LIMIT [--terminal].");
  }
  const limit = parseLimit(amount);
  const stage = join(scratch, "review");
  for (const dir of [scratch, stage, records]) {
    if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) stop("Check the scratch, review and records directories. Avoid links.");
  }
  for (const file of ["deployed.json", "trial.sqlite"]) {
    if (lstatSync(join(records, file), { throwIfNoEntry: false })) {
      stop("Check the existing deployment or trial. Do not repeat an upload or submission.");
    }
  }
  return {
    stage, validatePath: join(scratch, "validate.json"), previewPath: join(scratch, "preview.json"),
    limit, trial: { records, input, terminal: mode === "--terminal" },
  };
}

function trialFile(path, label, maxBytes) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.size > maxBytes) stop(`${label} must be a regular file no larger than ${maxBytes} bytes.`);
  return read(path, label);
}

function checkAnswer({ records, input, terminal }, bytes, comparison) {
  if (!readStaged(records, "comparison.json").equals(bytes)) stop("The saved comparison.json differs from the stage.");
  const original = trialFile(input, "INPUT_FILE", 262144);
  if (hash("sha256", original) !== comparison.inputSha256) stop("Use the exact original input bytes.");
  let value;
  try { value = toStagedInput(parseJobInput(original), comparison.inputEnvelope); }
  catch { stop("Check the original JSON and the staged input envelope."); }
  if (Buffer.byteLength(JSON.stringify({ input: value })) > 262144) stop("The wrapped request exceeds 256 KiB.");
  // result-checked writes up to 64 KiB of inline JSON followed by a newline.
  const saved = trialFile(join(records, "result.json"), "result.json", 65536 + 1);
  if (terminal) {
    // Match terminal.mjs before upload. Parsing first can hide duplicate fields or rounded numbers.
    const exact = saved.at(-1) === 10 ? saved.subarray(0, -1) : saved;
    if (hash("sha256", exact) !== comparison.resultSha256) {
      stop("The terminal helper needs the exact bytes in result.json. " +
        "Use result-checked with the original worker, ID and input. Keep the output unchanged.");
    }
  }
  const answer = parse(saved, "result.json");
  const json = JSON.stringify(answer);
  if (Buffer.byteLength(json) > 65536) stop("The inline answer in result.json exceeds 64 KiB.");
  if (hash("sha256", json) !== comparison.resultSha256) {
    stop("The inline answer in result.json differs from the saved result. Check the original worker, ID and input.");
  }
  const advice = trialAdvice(trialIssue(answer));
  if (advice) stop(advice);
}

function compare({ stage, validatePath, previewPath, timeout, limit, projectId, trial }) {
  const bytes = readStaged(stage, "comparison.json");
  const comparison = parse(bytes, "comparison.json");
  const name = comparison?.name;
  if (typeof name !== "string" || !/^[a-z][a-z0-9-]{0,30}$/.test(name) || name === "calculation") {
    stop("comparison.json needs a valid job name starting with a lowercase letter followed by up to 30 lowercase letters, digits or hyphens. It cannot be calculation.");
  }
  for (const key of ["entrySha256", "manifestSha256", "sourceSha256", "inputSha256", "resultSha256"]) {
    expect(isHash(comparison[key]), `${key} in comparison.json must be 64 lowercase hex characters.`);
  }
  const files = [[`jobs/${name}.ts`, "entrySha256"], [`jobs/${name}.json`, "manifestSha256"],
    ["jobs/calculation.ts", "sourceSha256"]].map(([path, key]) => {
    const data = readStaged(stage, path);
    const digest = hash("sha256", data);
    expect(digest === comparison[key], `${path} does not match comparison.json. Restore the compared file, or repeat the local run and both previews.`);
    return { path, data, bytes: data.length, digest };
  });
  // Parse the same bytes that were hashed. Invalid JSON fails the check below.
  let settings;
  try { settings = JSON.parse(files[1].data); } catch {}
  if (trial) {
    timeout = settings?.timeoutSeconds;
    if (!Number.isInteger(timeout) || timeout < 30 || timeout > 3600) stop("Check the staged timeout. Use 30 to 3600 whole seconds.");
    if (!trial.terminal && timeout > 120) stop("The Next.js example accepts at most 120 seconds.");
  }
  expect(settings?.name === name && settings.timeoutSeconds === timeout && settings.maxAttempts === 1,
    `jobs/${name}.json must set name ${name}, timeoutSeconds ${timeout} and maxAttempts 1. Use the same --timeout-seconds as when staging, or stage the job again.`);

  if (comparison.inputEnvelope !== undefined) {
    const schema = settings?.inputSchema;
    expect(comparison.inputEnvelope === "items" && schema?.type === "object" &&
      schema.additionalProperties === false && Array.isArray(schema.required) &&
      schema.required.length === 1 && schema.required[0] === "items" &&
      schema.properties?.items?.type === "array" && Object.keys(schema.properties).length === 1,
      "The input envelope in comparison.json needs a job with one required items array. Stage the original sample again.");
  }

  const [local, plan] = [["VALIDATE_JSON", validatePath, "validate", "validate"],
    ["PREVIEW_JSON", previewPath, "deploy", "deploy --dry-run"]].map(([label, path, operation, command]) => {
    const record = parse(trial ? trialFile(path, label, 1024 * 1024) : read(path, label), label);
    if (record?.schemaVersion !== 1 || record.operation !== operation || record.status !== "preview" ||
      record.mode !== "offline" || record.backend !== "local-process") {
      stop(`${label} is not offline ${command} output. Check the argument order or save it again.`);
    }
    expect(record.name === name && record.entry === `jobs/${name}.ts`, `${label} is for a different job. Repeat ${command} for jobs/${name}.ts.`);
    expect(record.timeoutSeconds === timeout && record.maxAttempts === 1, `${label} must show ${timeout} seconds and 1 attempt. Check jobs/${name}.json, then repeat ${command}.`);
    const listed = Array.isArray(record.files) ? record.files : [];
    expect(listed.length === 3, `${label} must list exactly 3 files. Check the job's imports, then repeat ${command}.`);
    for (const { path: file, bytes, digest } of files) {
      const item = listed.find(entry => entry?.file === file);
      expect(item?.bytes === bytes && item.digest === digest, `${file} does not match ${label}. Repeat ${command} from this stage.`);
    }
    return record;
  });
  for (const [key, label, valid] of [["bytes", "Bundle size", isSize], ["digest", "Bundle hash", isHash], ["bodyHash", "Upload body hash", isHash]]) {
    expect(valid(local[key]) && local[key] === plan[key], `${label} is invalid or differs between previews. Repeat both with the same stage, CLI 0.2.0 and esbuild 0.28.2.`);
  }
  const credit = limit !== null ? checkCredit(local, plan, limit, timeout, timeout > 30 || !!trial) : "";
  if (projectId) checkTarget(plan, projectId);
  if (trial) {
    if (problems.length) return;
    checkAnswer(trial, bytes, comparison);
    return `${name} ${timeout} ${local.maxCreditMicroUsd}`;
  }
  const envelope = comparison.inputEnvelope === "items"
    ? "\nThe staged job takes an items array. Keep the original array for local comparison."
    : "";
  return `Both offline previews match the 3 staged files for ${name}.${envelope}\nThe bundle is ${local.bytes} bytes with SHA-256 ${local.digest}.\nThis compares saved files only. It does not approve or start a deployment.${credit}`;
}

let result;
try {
  const args = process.argv.slice(2);
  result = compare(args[0] === "--trial-settings" ? trialOptions(args.slice(1)) : previewOptions(args));
} catch (error) {
  problems.push(error instanceof CheckError ? error.message : "Could not finish the comparison. Check the saved files.");
}
if (problems.length) {
  console.error(["Preview check failed.", ...problems.map(text => "- " + text)].join("\n"));
  process.exitCode = failureCode;
} else {
  console.log(result);
  if (confirmation) console.error(confirmation);
}
