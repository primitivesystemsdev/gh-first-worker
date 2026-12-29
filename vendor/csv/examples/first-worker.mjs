#!/usr/bin/env node
// Default: run the two local cases in worker-crash.mjs. --init, --stage-job and --save-csv
// write files. --compare-job runs reviewed code. Only --run-free-sample
// loads the hosted client.
import { ok } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { hash, randomUUID } from "node:crypto";
import {
  closeSync, fsyncSync, linkSync, lstatSync, mkdirSync,
  openSync, readFileSync, realpathSync, unlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkStdinSample, workerRuntimeError } from "./check-job-input.mjs";

const hostedGuide = "https://github.com/primitivesystemsdev/examples/blob/main/docs/hosted-export.md#try-the-export-without-cloning-the-repo";
const postgresGuides = "https://github.com/primitivesystemsdev/examples/blob/434d7bb7edd0ef25741d537d9eb3cb97ff7ca2af/examples";
const usage = `Usage: primitive-first-worker [--json | --check-input | --try-function './file.ts#exportName' [--run-trusted [--timing] [--timeout-ms N]] | --where [--demo [query | forecast]] | --size DEADLINE_MS MAX_SLOTS [--demo | --trial-arrivals MS,...] | --init --postgres [--tanstack | --nextjs | --report './file.mts#exportName'] | --init [(--example | --forecast | --from './file.ts#exportName' [--name LABEL]) [--separate-state]] | --check-entry ['./path/to/file.mts#exportName' | --name LABEL] | --stage-job ... | --check-stage ... | --compare-job ... | --check-preview ... | --trial-settings ... | --inspect-trial RECORDS_DIRECTORY | --run-free-sample [--save-csv NEW_FILE] | --help]

The SQLite examples need a private disk that survives restarts. Both the app
and worker must share it. A serverless app's disk is disposable and can lose the queue.

Stops a local worker after it saves a CSV, retries it with the same request ID,
then repeats the exercise with a changed ID.
Local commands need Node 24.24+ on 24.x or 26.15.1+ on 26.x.

  --json  Print one JSON observation for CI
  --where [--demo [query | forecast]]
          Check where a job can run. Print a suggestion and next test as JSON.
          Try --demo for a report on shared disk, or --demo query for a
          90-second PostgreSQL report with no queue or shared disk.
          Use --demo forecast for a 90-second standalone TypeScript forecast
          with no queue or shared disk. It shows the first step to a local match.
          All three use sample answers. None writes files or connects to a database.
          Or pipe the seven answers from https://primitivesystemsdev.github.io/examples/where/
          as one UTF-8 JSON object (4 KiB max). No code or customer data.
  --size DEADLINE_MS MAX_SLOTS [--demo | --trial-arrivals MS,...]
          Replay a queue offline. Compare 1 through MAX_SLOTS (1-64) in JSON.
          Pipe arrivalMs,runMs pairs, one per line, ordered by arrival, no header.
          DEADLINE_MS (1-86400000) includes queue wait. Use --demo for six reports.
          Or pipe the original stdout from successful --try-function --timing
          calls, one LF-terminated JSON line per arrival. Keep results private.
          --trial-arrivals 0,0 models two simultaneous reports. Supply 1-128
          ordered offsets in ms (0-86400000). Only calculation time is replayed,
          rounded up to at least 1 ms. Excludes startup and saving results.
  --check-input
          Read one synthetic JSON value from stdin offline (262144 bytes max).
          Print only byte counts or a diagnostic. Never save or submit the sample.
  --try-function './src/report.ts#buildReport' [--run-trusted [--timing] [--timeout-ms N]]
          Pipe synthetic JSON from sample.json. Review the entry digest and
          input size without loading the app or creating a queue. This checks
          neither the export nor its imports. Read the source and imports first.
          Only --run-trusted executes the calculation with your permissions.
          Use a pure function. Entry, input and JSON output up to 256 KiB each.
          The trial prints the result and removes its temporary queue.
          --timing adds calculationMs for one call including awaited work.
          It excludes module loading, JSON parsing and saving the result.
          Allow 120000 ms for a 90-second job. Default 30000, range 1-3600000.
  --init  Create a new first-export directory with the SQLite worker and tests.
          In a new worker, work-checked ID YYYY-MM checks the saved month.
          Already requested a CSV? Skip setup. In the original trusted
          first-export directory, run node worker.mjs status ID with your ID.
  --init --postgres
          Create postgres-worker for an app with PostgreSQL and no shared disk.
          Includes a TypeScript report, HTTP routes and an optional worker
          for closed months that take longer than five minutes.
          Setup only copies files. It never installs pg or connects to a database.
  --init --postgres --report './bills.mts#buildReport'
          Copy one self-contained TypeScript query for live PostgreSQL data.
          Use a dedicated worker and a new schema. Setup never runs your code
          or connects to pg. Keep the original worker for existing requests.
  --init --postgres --tanstack
          Create the same postgres-worker with two inactive TanStack Start templates
          in postgres-worker/tanstack. Setup never changes your app. You review
          and place the route and browser client, then write the access checks.
  --init --postgres --nextjs
          Create the same postgres-worker with three inactive templates in
          postgres-worker/nextjs. Use Next.js 16 with TypeScript and a root
          app/ directory. Setup writes only postgres-worker/. It leaves the
          app routes, dependencies, access controls and database alone.
          You review and place the route, browser client and report button,
          then write the access checks. The output lists each destination.
  --init --example
          Create invoice-worker with a TypeScript function, sample input and worker.
          Use route.mjs to save a job and return 202 from your own server.
          Generate a client from openapi.json. See route.md for recovery.
          For an optional test, run node --test route.test.mjs.
          Finish the invoice locally before staging it with --stage-job.
  --init --forecast
          Create forecast-worker with a .ts calculation, sample input and worker.
          Setup never runs the forecast. Finish one request locally, then pass
          its ID to --stage-job. For HTTP, see forecast-worker/route-demo.mjs.
  --init --from './src/report.ts#buildReport'
          Create first-job for your trusted .ts, .mts or .mjs function.
          Review your code first. check-module imports it without calling
          the function. preview, work-checked and work-next run your code.
          Request a job from Node with first-job/client.mjs. For a Fetch
          handler, see first-job/route.mjs and the generated README.
          After a lost reply, use the original worker, disk and input bytes.
          confirm ID < sample.json checks the input and job definition
          without running the job or making another request.
          Stop on error or conflict, even with exit code 0.
          A pending job may be running. With no other worker active, use
          work-checked ID < sample.json for one approved pickup.
          For a 15-minute job on macOS or Linux, allow 20 minutes including startup.
          node first-job/worker.mjs work-checked ID --timeout-ms 1200000 < sample.json
          After a timeout, confirm again. A result may already be saved.
          For "succeeded", result-checked ID < sample.json reads the saved answer.
          Both checked commands fail on a mismatch.
          For continuous pickup on macOS or Linux, review your code first,
          then run node first-job/worker.mjs serve in the foreground.
          The default limit is 30 seconds per call, including startup.
          Ctrl-C stops new pickups. An active call keeps its limit.
          After the first save, node first-job/worker.mjs summary prints counts only.
          Use pending for IDs or status ID for one request.
          Append --name v2 to create a separate first-job-v2 directory.
          Use 1-32 lowercase letters, digits or hyphens. Start with a letter or digit.
          For preview, request, confirm, work-checked and result-checked in
          a generated worker, replace < sample.json with --input-file sample.json
          to read the original bytes directly. Put the file option last.
  --separate-state
          Add this last, after --init --example, --init --forecast or --init --from,
          to keep the queue in state/ inside the generated worker directory. Mount that folder,
          then run prepare-state once for a new queue. Never prepare on restart.
  --check-entry ['./path/to/file.mts#exportName' | --name LABEL]
          Optional check before staging. Link a .ts or .mts export as ESM without
          running it, loading its imports, writing files or uploading anything.
          Omit the argument to check the entry in first-job/job.json.
          For first-job-v2/job.json use --check-entry --name v2.
          Keep --name v2 on --stage-job and --check-stage.
          Uses Node’s experimental VM modules. Check that the export is callable.
  --stage-job COMPLETED_ID JOB_NAME NEW_DIRECTORY [--name LABEL] [--timeout-seconds N] < sample.json
          From your trusted app root, confirm the original synthetic bytes.
          Use --name v2 for first-job-v2. Omitting --name selects first-job.
          Stage one self-contained .ts or .mts calculation and a trial schema
          in a new private directory. In a CommonJS app, use .mts.
          Static runtime imports fail before the directory is created. For types,
          use import type or export type. Dynamic import() and require() are not checked.
          Use a plain JSON object or a list. Lists take 1–1,000 values of one
          type (numbers, short strings or booleans) or matching flat records.
          An object field can also hold a single flat record, like a date range.
          Pass the original bytes to both local commands. A staged list
          travels in the items field.
          The saved answer must fit in 64 KiB of UTF-8 JSON.
          Allow 30 seconds by default or specify 30 to 3600 whole seconds.
          Use the same timeout for staging, comparison and both preview checks.
  --check-stage COMPLETED_ID JOB_NAME DIRECTORY [--name LABEL] [--timeout-seconds N] < sample.json
          Returning to an existing review directory? From your trusted app root,
          check its files against the saved request and original calculation.
          Use the original sample bytes, job name, worker label and timeout.
          Offline and read-only. Never runs the staged code or checks its imports.
          A match proves identical contents. It cannot show which request or
          staging run created the directory.
  --compare-job DIRECTORY [--timeout-seconds N] < sample.json
          Review all staged files first. This executes your calculation locally
          with your permissions. Use only trusted offline code with no side effects.
          Compare the result with the saved answer for the same input bytes.
          If hostedTrialIssue appears, the local match stands. Stop before building or uploading.
  --check-preview DIRECTORY VALIDATE_JSON PREVIEW_JSON [--timeout-seconds N] [--max-credit-micro-usd LIMIT [--development-project ID]]
          Check saved offline validate and deploy --dry-run output against
          the staged files. Never runs the staged code or deploys anything.
          A run can reserve credit even if deploying costs nothing. Set a limit in
          whole micro-USD to check the saved estimates for one attempt.
          Above 30 seconds, supply the timeout and credit limit in the order shown.
          Add --development-project ID last, after the credit limit, to check that
          PREVIEW_JSON targets that project in development on primitivesystems.dev.
          The ID is prj_ followed by 32 lowercase hex characters.
          This stays offline. It never checks an account or approves a run.
  --trial-settings SCRATCH RECORDS INPUT_FILE --max-credit-micro-usd LIMIT [--terminal]
          After a local match, check SCRATCH/review, SCRATCH/validate.json and
          SCRATCH/preview.json against the input and saved answer in RECORDS.
          Print the job name, timeout in seconds and estimate in micro-USD on
          one line separated by spaces. Use --terminal for the terminal helper
          (up to 3600 seconds). The Next.js example stops at 120 seconds.
          Offline and read-only. This does not check a destination or approve a run.
  --inspect-trial RECORDS_DIRECTORY
          Lost a reply from the hosted terminal trial? Wait for the writer to stop.
          Read trial.sqlite offline without a key on macOS or Linux. Use the original
          private folder on the same machine and user account, without links or backups.
          Exit 0 recovers a locally saved run ID. Keep it private. The hosted result
          remains unverified. Use the terminal helper's read step to check the answer.
          Exit 1 means prepared, unknown or unreadable. Never submit again to check.
  --help Print this help without running anything

  --run-free-sample [--save-csv NEW_FILE]
          Optional way to evaluate managed execution without a persistent host.
          Start a real job on primitivesystems.dev with 200 synthetic rows.
          This fixed export does not upload, run or test your code.
          It needs network access. Get explicit approval before using the
          shared, limited capacity. Read this first.
          ${hostedGuide}
          Progress goes to an interactive terminal on stderr. The result is JSON on stdout.
          The client requests cleanup when it has a trial token.
          With permission, add --save-csv report.csv to keep the verified
          download after deletion is requested and revocation confirmed.
          Use a new .csv filename in this private directory on macOS or Linux
          with local hard links. The CLI tests linking with an empty private
          file before opening a trial. Start with a letter or digit. Use only ASCII
          letters, digits, dots, underscores and hyphens, up to 128 characters.
          The JSON receipt confirms hosted verification only. Wait for exit
          code 0 and the save confirmation before using the CSV.
          Keep the JSON receipt even if saving fails. Do not run the trial again.
          Other commands need no hosted access. Review your own code before running it.

Exit codes: 0 success, 1 command failed, 2 bad arguments`;

const script = fileURLToPath(new URL("./worker-crash.mjs", import.meta.url));
const guide = "https://github.com/primitivesystemsdev/examples/blob/main/docs/first-worker.md";
const deadlineMs = 30_000; // Per case.
const exits = [42, 0];
const rows = 100_000;
const sha256 = "0521686ea4ff8ff6890666933705c377ba11b5cbc4a9bc39f91a015d6b43b10e";

function runCase(requestId, flags, records) {
  const child = spawnSync(process.execPath, [script, ...flags], {
    encoding: "utf8",
    // Sandboxed runners may allow writes only in their chosen temporary directory.
    // Pass that path alone so the exercise never inherits the caller's other settings.
    env: { [process.platform === "win32" ? "TEMP" : "TMPDIR"]: tmpdir() },
    killSignal: "SIGKILL",
    maxBuffer: 64 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: deadlineMs,
  });
  const fail = (reason) => {
    throw Error(`The ${requestId} request ID case ${reason}.`);
  };
  if (child.error?.code === "ETIMEDOUT") fail(`exceeded ${deadlineMs / 1000} seconds`);
  if (child.error) fail(`could not complete (${child.error.code})`);
  if (child.status !== 0) fail(`stopped with ${child.signal ?? `exit code ${child.status}`}`);
  // The exercise prints exactly one line, so compare all of it.
  if (child.stdout !== JSON.stringify({ exits, writes: records, rows, sha256 }) + "\n") {
    fail("printed an unexpected result");
  }
  return { requestId, exits, records, rows, sha256 };
}

function namedOptions(label, separate) {
  return `--name ${label}${separate ? " --separate-state" : ""}`;
}

function functionGuide(directory, separate) {
  const next = directory === "first-job-v2" ? "v3" : "v2";
  return readFileSync(new URL("./first-job.md", import.meta.url), "utf8")
    .replace("--name v2", namedOptions(next, separate))
    .replaceAll("first-job-v2", "first-job-" + next)
    .replaceAll("first-job/", directory + "/");
}

// Create one directory directly under the app. An occupied name, including
// a symlink, must fail before we open anything in it.
// Write the adapter without loading app code, opening a database or reading a sample.
async function writeFunction(root, spec, directory, readme, separate) {
  const { describeJob, moduleHint } = await import("./function-worker.mjs");
  const config = describeJob(root, spec);
  // The worker accepts only this fixed marker, never a path.
  if (separate) {
    config.state = "separate";
    config.queue = directory;
    readme = readme.replace("## Check the module", stateSetup(directory) + "\n## Check the module");
  }
  const files = [
    ["job.json", JSON.stringify(config, null, 2) + "\n"],
    ["worker.mjs", readFileSync(new URL("./function-worker.mjs", import.meta.url))],
    ["_serve.mjs", readFileSync(new URL("./own-function/serve.mjs", import.meta.url))],
    ["client.mjs", readFileSync(new URL("./function-client.mjs", import.meta.url))],
    ["save-text.mjs", readFileSync(new URL("./function-save-text.mjs", import.meta.url))],
    ["client.d.mts", readFileSync(new URL("./function-client.d.mts", import.meta.url))],
    ["route.mjs", readFileSync(new URL("./function-route.mjs.template", import.meta.url))],
    ["route.d.mts", readFileSync(new URL("./function-route.d.mts", import.meta.url))],
    ["check-job-input.mjs", readFileSync(new URL("./check-job-input.mjs", import.meta.url))],
    ["README.md", readme],
    ["LICENSE", readFileSync(new URL("../LICENSE", import.meta.url))],
    [".gitignore", "*.sqlite*\n*.jsonl\n.env*\nnode_modules/\n"],
  ];
  const target = join(root, directory);
  mkdirSync(target, { mode: 0o700 });
  if (separate) {
    mkdirSync(join(target, "state"), { mode: 0o700 });
    // Git keeps the folder but ignores everything saved in it.
    files.push(["state/.gitignore", "*\n!.gitignore\n"]);
  }
  for (const [name, data] of files) {
    writeFileSync(join(target, name), data, { flag: "wx", mode: 0o600 });
  }
  return moduleHint(spec, separate);
}

// Printed instructions pass the new app folder, so every block works from its parent.
// Generated guides omit it because their commands run inside the app.
function stateSetup(directory, app) {
  const run = (command) => app ? `(cd ./${app} && ${command})` : command;
  return `This worker uses \`${app ? app + "/" : ""}${directory}/state/\` for its queue. Mount the same private local
volume there in both processes on one host. Leave the executable files
outside the volume. Exclude \`**/*.sqlite*\` when building images.

For a NEW queue only, confirm the correct empty volume is mounted and
writable by the worker. Run this once from ${app ? `the directory that holds \`${app}/\`` : "the app directory"}.

    ${run(`node ${directory}/worker.mjs prepare-state`)}

For a restart, skip preparation. Run \`${run(`node ${directory}/worker.mjs summary`)}\`
and check the expected counts and a known ID before taking requests. If it fails,
stop and restore the original mount. Never initialize a replacement to recover
a job. A different volume for the same function and name can look identical.
Keep a separate volume per job and environment.
`;
}

function blockNote(app) {
  return `Run each block from this directory in sh, Bash or Zsh. Each one enters
${app} in a subshell, so it works in a fresh shell and leaves you here.`;
}

// Keep confirmation separate. A conflict is a successful read with exit code 0.
function checkedSteps(directory, app) {
  const step = (action) => {
    const command = `node ${directory}/worker.mjs ${action} demo-1 < sample.json`;
    return app ? `(cd ./${app} && ${command})` : command;
  };
  return `Missed the receipt? Don't save again. From this same directory, now or
in a new terminal, check the original save without running the job.
Keep the original worker, disk and exact sample.json bytes, including
line endings. Another copy can match the same ID and input.
For an editor task, use --input-file sample.json instead of < sample.json
on the generated worker. See ${app ? app + "/" : ""}${directory}/README.md.

  ${step("confirm")}

Stop on error or "conflict", even with exit code 0. A failed check doesn't
prove the save was lost. For "succeeded", skip to result-checked.
A "pending" job may be running. Start it only if no worker is processing
it and you approve running the code with your permissions.${app ? "" : `
For a 15-minute job on macOS or Linux, allow 20 minutes including startup.
Replace "work-checked demo-1" with "work-checked demo-1 --timeout-ms 1200000".`}

  ${step("work-checked")}

After a timeout or lost reply, confirm again. A result may already be saved.
Read the answer only after "succeeded".

  ${step("result-checked")}`;
}

function comparisonSteps(spec, directory) {
  if (spec.includes(".mjs#")) return `No persistent host? One optional sample shows managed execution. It needs
network access and permission, and runs only a fixed synthetic export.
${hostedGuide}`;

  const label = directory === "first-job" ? "" : " --name " + directory.slice("first-job-".length);
  const options = label + " --timeout-seconds 120 < sample.json";
  return `No persistent host? Compare a self-contained calculation locally after demo-1
succeeds. This example allows 120 seconds for a 90-second report. No account
or upload. Replace primitive-first-worker with the launcher and version you
used above, without --init or its arguments. Run from this app in Bash or Zsh.

  primitive-first-worker --check-entry${label}

Stop on error. Review imports and side effects. Keep the original disk and
synthetic input. If staging may have started, skip this block. For a new
copy, save the private path printed before staging.

  scratch=$(mktemp -d "\${HOME:?}/report.XXXXXXXX") &&
    printf '%s\\n' "$scratch" &&
    primitive-first-worker --stage-job demo-1 measure "$scratch/review"${options}

In a new shell, set scratch to the original printed path. If unsure, stop.
Check the copy against ${directory}/ without running the staged code.

  stage= &&
    primitive-first-worker --check-stage demo-1 measure "\${scratch:?}/review"${options} &&
    cat "$scratch/review/jobs/"* &&
    stage="$scratch/review"

Stop unless all five files match. Read the three job files. Compare in this
shell only if you approve running the code again with your permissions.

  primitive-first-worker --compare-job "\${stage:?}" --timeout-seconds 120 < sample.json

Stop on an error or hostedTrialIssue. After a match, skip to "For the build"
for an optional offline preview. Keep demo-1 and the existing copy.
https://github.com/primitivesystemsdev/examples/blob/e3cb1623bc5b7dfaa8889c9d8da266d5e01ca268/examples/first-worker-package/README.md#stage-a-job-that-takes-over-30-seconds`;
}

async function installFunction(spec, directory, separate) {
  const hint = await writeFunction(process.cwd(), spec, directory, functionGuide(directory, separate), separate);
  console.log(`Created ${directory}. Review ${directory}/job.json, your code and its imports first.${hint}
Keep the app and ${directory} on one private disk that survives restarts.
A serverless app's disk is disposable and can lose the queue.

Check the module in the worker environment. This runs top-level code with
your permissions without calling the function or opening the queue.

  node ${directory}/worker.mjs check-module

Stop unless you see {"status":"loaded"} and the command succeeds.${separate ? "\n" + stateSetup(directory) : ""}

Use a small synthetic sample.json that your function accepts.
Save once from this directory. Use a new ID only for new work.

  node ${directory}/worker.mjs request demo-1 < sample.json

${checkedSteps(directory)}

For an optional preview that runs your function without saving, see ${directory}/README.md.
It also shows how to connect ${directory}/route.mjs to your web app.
POST saves an approved job. GET checks it without submitting it again.
To keep working on macOS or Linux, run node ${directory}/worker.mjs serve
from this directory. The default time limit is 30 seconds per call.
For a 15-minute calculation, add --timeout-ms 1200000 for a 20-minute limit.
Ctrl-C stops new pickups. An active call can finish within its limit.

After saving, use node ${directory}/worker.mjs summary to count pending and
completed jobs. See ${directory}/README.md for recovery steps.

${comparisonSteps(spec, directory)}`);
}

// Use a .mts entry even inside a CommonJS project. Keep the example independent
// of any existing app, package manager or first-job directory.
async function installExample(separate) {
  const root = "invoice-worker";
  const readme = functionGuide("first-job", separate)
    .replaceAll("./src/report.ts", "./report.mts")
    .replace("Run from the app package that owns the entry.",
      "Run every command inside `invoice-worker/`, the app root for this guide. " +
      "Keep `report.mts`, `sample.json` and `first-job/` together. " +
      "From an HTTP handler one level above, import `./invoice-worker/first-job/client.mjs`. " +
      "Map each user’s local request ID to a unique queue ID and reuse it on retries.")
    .replace("From the parent directory,", "From `invoice-worker/`,");
  // Read these before creating anything, so a missing file leaves no directory behind.
  const route = ["route.mjs", "route.d.mts", "route.test.mjs.template", "route.md"].map((name) =>
    [name.replace(/\.template$/, ""), readFileSync(new URL("./invoice-job/" + name, import.meta.url))],
  );
  route.push(["openapi.json", readFileSync(new URL("./invoice-openapi/openapi.json", import.meta.url))]);
  mkdirSync(root, { mode: 0o700 });
  const create = { flag: "wx", mode: 0o600 };
  writeFileSync(join(root, "report.mts"), `// Synthetic invoice amounts in cents. Keep a sum this small inline in a real app.
export function buildReport(cents: number[]) {
  if (!Array.isArray(cents) || !cents.length ||
      !cents.every(n => Number.isSafeInteger(n) && n >= 0)) {
    throw new Error("Use whole, nonnegative amounts in cents.");
  }
  const total = cents.reduce((sum, n) => sum + n, 0);
  if (!Number.isSafeInteger(total)) throw new Error("Total exceeds the safe integer range.");
  return { count: cents.length, total };
}
`, create);
  writeFileSync(join(root, "sample.json"), "[50, 75, 125]\n", create);
  for (const [name, data] of route) writeFileSync(join(root, name), data, create);
  await writeFunction(root, "./report.mts#buildReport", "first-job", readme, separate);
  console.log(`Created invoice-worker without running the report or saving any requests.
Keep it on one private disk that survives restarts. A serverless app's disk
is disposable and can lose the queue.

Stop and review invoice-worker/report.mts and invoice-worker/first-job/job.json
before running anything below.
${blockNote(root)}
${separate ? "\n" + stateSetup("first-job", root) : ""}
Preview runs the function with your normal permissions. Expect
{"count":3,"total":250} in cents. Then the same input is saved as demo-1.

  (cd ./invoice-worker &&
    node first-job/worker.mjs preview < sample.json &&
    node first-job/worker.mjs request demo-1 < sample.json)

${checkedSteps("first-job", root)}

To accept invoices over HTTP, call invoice-worker/route.mjs from your own server.
Run the worker separately. Generate a client from invoice-worker/openapi.json.
If you lose the submitInvoice reply, check without resubmitting. Call
confirmInvoice (POST /invoices/requests/confirm) as the same user with the
original ID and amounts in order. Call getInvoice only after a 200 match.
See invoice-worker/route.md for authentication, response codes and rate limits.
This test uses a private copy. Run it before editing the report.

  (cd ./invoice-worker && node --test route.test.mjs)

After saving, run node ./invoice-worker/first-job/worker.mjs summary to
count pending and completed jobs. To compare a completed invoice locally,
use --stage-job inside invoice-worker with the same ID and sample.json.
See invoice-worker/first-job/README.md for time limits and how to stop the worker.
Commands in that guide run inside invoice-worker.
To edit report.mts, finish pending work first. After editing, rerun this installer
inside invoice-worker with --init --from './report.mts#buildReport' ${namedOptions("v2", separate)}.
See invoice-worker/first-job-v2/README.md for setup. The example route still
points to first-job. Keep earlier IDs on their original queue.`);
}

// The setup message starts in the parent. The generated guide starts in the
// project. Keep the same review directory across all three commands and fresh shells.
function forecastStaging(separate, parent = false) {
  const at = parent ? "forecast-worker/" : "";
  const run = command => parent ? `(cd ./forecast-worker &&\n    ${command})` : command;
  const stage = "primitive-first-worker --stage-job demo-1 measure review < sample.json";
  const check = "primitive-first-worker --check-stage demo-1 measure review < sample.json &&\n" +
    "    cat review/jobs/calculation.ts review/jobs/measure.json review/jobs/measure.ts";
  const compare = "primitive-first-worker --compare-job review < sample.json";
  return `The terminal sample (demo-1) returns \`{"trials":10000,"stockouts":623,"totalShortfall":9774}\`.

Run these blocks in Bash or Zsh ${parent ? "from the directory containing" : "inside"} \`forecast-worker/\`.
Replace \`primitive-first-worker\` with the same launcher and version you
used for setup, without \`--init\` or its options. For a local CLI, use an
absolute path and quote it if it contains spaces.

Keep \`${at}forecast.ts\`, \`${at}sample.json\` and \`${at}first-job/\` unchanged.${separate ? `
Keep the original \`${at}first-job/state/\` mounted.` : ""}

If \`${at}review/\` exists or staging may have started, skip the first block
and go to the check. Otherwise, stage once after demo-1 succeeds. This copies your
code to \`${at}review/\` without running or uploading it. Keep that directory
private and out of Git.

    ${run(stage)}

Stop if staging fails. After staging, or whenever you return, check the copy.
This runs no staged code and shows the three job files only after a match.

    ${run(check)}

If the check fails, stop. Leave \`${at}review/\` unchanged and don't stage again.
A match proves identical contents only. It cannot show which request or
staging run created the directory.

If you only wanted to check the copy, stop here. To continue,
review all three files before comparing. The next command runs that code
with your permissions. Approve it separately and only if you trust it.

    ${run(compare)}

Expect \`{"mode":"local","matchesSavedResult":true,"job":"measure"}\`.
This is a local check. It deploys nothing.
`;
}

// A single .ts entry with a flat sample, so the finished request can be staged.
async function installForecast(separate) {
  const root = "forecast-worker";
  const readme = functionGuide("first-job", separate)
    .replaceAll("./src/report.ts", "./forecast.ts")
    .replaceAll("buildReport", "forecast")
    .replace("Run from the app package that owns the entry.",
      "Keep `forecast.ts`, `sample.json` and `first-job/` together.")
    .replace("From the parent directory,", "For a new queue in `forecast-worker/`,")
    .replace("in the same parent directory.", "inside `forecast-worker/`.")
    .replace(/^Repeat the request with the same ID.*\n\n/m, "")
    .replace("## Check the module", (heading) =>
      "Run every command inside `forecast-worker/` on the original disk.\n" +
      "Lost the HTTP reply for `route-demo-1`? Run `node route-demo.mjs read` instead.\n\n" +
      "If `review/` exists or staging may have started, skip to\n" +
      "[Stage the finished forecast](#stage-the-finished-forecast).\n" +
      "Otherwise, if you may have saved `demo-1`, skip setup and saving.\n" +
      `[Check the original input](#did-my-request-save).\n\n${heading}`)
    .replace("## Save a text result as a file", (heading) =>
      `## Stage the finished forecast\n\n${forecastStaging(separate)}\n${heading}`);
  // Read the sample and demo before creating the project.
  const files = [
    ["forecast.ts", "forecast.ts"],
    ["sample.json", "forecast-sample.json"],
    ["route-demo.mjs", "forecast-http.mjs.template"],
  ].map(([name, asset]) =>
    [name, readFileSync(new URL("./bring-a-job/" + asset, import.meta.url))],
  );
  files.push(["package.json", JSON.stringify({ private: true, type: "module" }, null, 2) + "\n"]);
  mkdirSync(root, { mode: 0o700 });
  for (const [name, data] of files) writeFileSync(join(root, name), data, { flag: "wx", mode: 0o600 });
  await writeFunction(root, "./forecast.ts#forecast", "first-job", readme, separate);
  console.log(`Created forecast-worker without running the forecast or saving any requests.
Keep it on one private disk that survives restarts. A serverless app's disk
is disposable and can lose the queue.

Stop and review forecast-worker/forecast.ts, forecast-worker/sample.json and
forecast-worker/first-job/job.json before running anything below.
${blockNote(root)}

Lost the HTTP reply for route-demo-1? Run node route-demo.mjs read inside
forecast-worker/ instead.
If forecast-worker/review/ exists or staging may have started, skip to
"Stage the finished forecast" below. Otherwise, if you may have saved demo-1,
skip setup and saving. Go to "Missed the receipt?"
${separate ? "\n" + stateSetup("first-job", root) : ""}
Save the sample once as demo-1.

  (cd ./forecast-worker && node first-job/worker.mjs request demo-1 < sample.json)

${checkedSteps("first-job", root)}

Stage the finished forecast

${forecastStaging(separate, true)}
See forecast-worker/first-job/README.md for previews, lost receipts, time limits
and edits. Commands in that guide run inside forecast-worker.
To try POST and GET with a separate request, review forecast-worker/route-demo.mjs.`);
}

const postgresTemplates = {
  tanstack: [
    ["route.ts", "tanstack-postgres/reports.$.ts"],
    ["client.ts", "next-postgres/client.ts"],
  ],
  nextjs: [
    ["route.ts", "next-postgres/route.ts"],
    ["client.ts", "next-postgres/client.ts"],
    ["NovemberReport.tsx", "next-postgres/NovemberReport.tsx"],
  ],
};

function installPostgres(framework) {
  // Read the ZIP contents and the additional service files before creating anything.
  const root = "postgres-worker";
  const server = [
    "README.md", "demo-orders.sql", "demo.mjs", "input.d.mts", "input.mjs", "queue.d.mts", "queue.mjs",
    "report.mts", "route.d.mts", "route.md", "route.mjs", "route.test.mjs", "schema.sql",
  ];
  const manifest = {
    name: "primitive-postgres-worker",
    private: true,
    engines: { node: ">=24.24.0 <25 || >=26.15.1 <27" },
    dependencies: { pg: "8.23.1" },
  };
  const files = [
    ["LICENSE", readFileSync(new URL("../LICENSE", import.meta.url))],
    ["check-job-input.mjs", readFileSync(new URL("./check-job-input.mjs", import.meta.url))],
    ...server.map(name => ["server/" + name, readFileSync(new URL("./postgres-worker/" + name, import.meta.url))]),
    ["server/service.mjs", readFileSync(new URL("./postgres-service/service.mjs", import.meta.url))],
    ["server/SERVICE.md", readFileSync(new URL("./postgres-service/SERVICE.md", import.meta.url))],
    ["package.json", JSON.stringify(manifest, null, 2) + "\n"],
  ];
  // The .template suffix keeps the app from compiling these before they are connected.
  if (framework) {
    files.push(...postgresTemplates[framework].map(([name, source]) =>
      [`${framework}/${name}.template`, readFileSync(new URL("./" + source, import.meta.url))]));
  }
  mkdirSync(root, { mode: 0o700 });
  mkdirSync(join(root, "server"), { mode: 0o700 });
  if (framework) mkdirSync(join(root, framework), { mode: 0o700 });
  for (const [name, data] of files) writeFileSync(join(root, name), data, { flag: "wx", mode: 0o600 });
  console.log(`Created postgres-worker. Setup did not install pg or open a database connection.
Review the files, then check the HTTP routes offline from this directory.

  node --test postgres-worker/server/route.test.mjs

For one pass, review the dedicated pool setup in postgres-worker/server/SERVICE.md
before running node postgres-worker/server/service.mjs --once.
`);
  if (!framework) {
    console.log(`For the month-end report, open postgres-worker/server/README.md. Use the shell
block under "From the ZIP" to install the driver, then follow "Set up the local
database" with a new disposable local PostgreSQL 17 database.
For fixed orders, try work-closed-month after confirming the saved request.`);
    return;
  }
  console.log(`Reserve /reports and its children by default. Keep the original path for
saved requests.

If /reports is a page, use /api/reports instead for the new worker. Follow
"Keep an existing reports page" in postgres-worker/server/route.md before
copying. Set reportPath in the client and pass it to handleReportRequest
in the route.

For the app demo, open postgres-worker/server/README.md. From the app root,
use only the shell block under "From the ZIP" to install the driver. Set up
a disposable local PostgreSQL 17 database through demo-orders.sql. Stop there.
Submit only from the app.
`);
  if (framework === "nextjs") {
    console.log(`Setup did not change your Next.js app. The three templates stay inactive until
you add them. These paths assume Next.js 16 with TypeScript, a root app/
directory and postgres-worker/ next to app/.

Check paths, access rules and middleware first. Keep existing files.
Assume no base path, rewrites or trailing slash.

  lib/report-access.ts
    Write this server-only file yourself. Export these three names.
      authorizedReportOwner  Check the session and report permission on every request.
                             Return a stable key for that account and user, or null.
                             Never take the owner from the browser.
      reportOrigin           The exact public origin from trusted server settings,
                             without a trailing slash. Never use the Host header.
      pool                   A server-side pg.Pool on the same primary as the worker
  app/reports/[[...path]]/route.ts or app/api/reports/[[...path]]/route.ts
    Use postgres-worker/nextjs/route.ts.template
    Quote this path in a shell.
  lib/order-report.ts
    Use postgres-worker/nextjs/client.ts.template
  app/NovemberReport.tsx
    Use postgres-worker/nextjs/NovemberReport.tsx.template

Use pg at runtime and @types/pg for development. Check existing versions.
Next.js does not start the worker. Run it separately.

Lost the reply after starting the demo report? Do not start it again. Signed in
to the original account, check the original ID and month from browser code.

  await orderReport("next-november", "2026-11").confirm()

These are the demo values. For any other report, use its own original ID and month.
confirm() only reads. In the demo, leave the box unchecked and choose Check report.

Use the templates above. Skip the setup command in the Next.js guide.
${postgresGuides}/next-postgres/README.md#add-one-app-router-route`);
    return;
  }
  console.log(`Setup did not change your TanStack Start app. The two templates stay inactive
until you add them. The guide expects postgres-worker/ in the app root.

Review these locations for conflicts first. Keep existing files. Only use
the templates once you have checked your access rules and paths.

  src/routes/reports.$.ts or src/routes/api.reports.$.ts
    Use postgres-worker/tanstack/route.ts.template
    Check src/routes for anything else that serves this path or its children.
  src/lib/order-report.ts
    Use postgres-worker/tanstack/client.ts.template
  src/lib/report-access.server.ts
    Write this server-only file yourself. Export these three names.
      authorizedReportOwner  Check the session and report permission on every call.
                             Never take the owner from the caller.
      reportOrigin           The exact trusted origin of your app
      pool                   A server-side pg.Pool on the primary

Lost the demo reply? As the same user, leave the box unchecked and choose
Check to confirm the original ID and month. Do not start the report again.

Use the templates above. Skip the setup command in the TanStack Start guide.
${postgresGuides}/tanstack-postgres/README.md#add-one-server-route`);
}

const csvRecovery = "A new directory starts a separate queue. If you lost a reply, do not resubmit. " +
  "Find the original trusted worker and matching SQLite files. Run node worker.mjs status ID there with your ID. " +
  "Stop on any error or a different ID or month.";

async function installStarter(spec, directory, example, separate) {
  if (example) return installExample(separate);
  if (spec !== undefined) return installFunction(spec, directory, separate);

  // Check only names in this directory. Never open the database or follow a link.
  const entry = (name) => lstatSync(name, { throwIfNoEntry: false });
  const database = entry("first-export.sqlite");
  const companions = ["-journal", "-wal", "-shm"].map((suffix) => entry("first-export.sqlite" + suffix)).filter(Boolean);
  const irregular = (database && !database.isFile()) || companions.some((file) => !file.isFile());
  if (irregular || (!database && companions.length)) {
    console.error("Stop. Keep the SQLite files together. Find the matching database and companion files " +
      "or a consistent backup before opening the queue.");
    process.exitCode = 1;
    return;
  }
  // A starter can be renamed before its first request. Older copies lack save-csv.mjs.
  const looksLikeStarter = entry("worker.mjs") && entry("worker.test.mjs") &&
    (entry("save-csv.mjs") || entry("check-result-sdk.mjs"));
  if (database || looksLikeStarter) {
    const reason = database
      ? "Found first-export.sqlite here. Keep the SQLite files together."
      : "This directory already looks like a CSV starter.";
    console.error(reason + " " + csvRecovery);
    process.exitCode = 1;
    return;
  }
  const files = [
    "worker.mjs", "worker.test.mjs", "save-csv.mjs", "README.md",
    "verify-job.mjs", "check-result.mjs", "check-result-sdk.mjs", "jobs/csv-export.ts", "jobs/csv-export.json",
  ].map((name) =>
    [name, readFileSync(new URL("./first-export/" + name, import.meta.url))],
  );
  const starter = { private: true, type: "module", scripts: { test: "node --test worker.test.mjs" } };
  files.push(["package.json", JSON.stringify(starter, null, 2) + "\n"]);
  files.push(["LICENSE", readFileSync(new URL("../LICENSE", import.meta.url))]);
  files.push([".gitignore", "first-export.sqlite*\n*.csv\n.save-csv-*.tmp\nnode_modules/\n.env*\n.primitivectl/\n"]);
  mkdirSync("first-export", { mode: 0o700 });
  mkdirSync("first-export/jobs", { mode: 0o700 });
  for (const [name, data] of files) {
    writeFileSync("first-export/" + name, data, { flag: "wx", mode: 0o600 });
  }
  console.log(`Created first-export. From this directory, run

  cd first-export &&
  node --test worker.test.mjs &&
  node worker.mjs request november 2026-11 &&
  node worker.mjs work-checked november 2026-11 &&
  node worker.mjs status november

After it succeeds, save a verified copy under a new filename on macOS or Linux.

  node save-csv.mjs november 2026-11 november.csv`);
}

// npm exec can move from a subdirectory to the containing workspace root.
// Use INIT_CWD only to detect that change, never as a destination.
function npmChangedDirectory() {
  const { npm_lifecycle_event, INIT_CWD } = process.env;
  return npm_lifecycle_event === "npx" && INIT_CWD && INIT_CWD !== process.cwd();
}

// Refuse occupied names (including dangling links) before opening a trial.
// The final hard link also protects a file created while the sample runs.
function csvDestinationError(file) {
  if (process.platform !== "darwin" && process.platform !== "linux") {
    return "Saving a CSV requires macOS or Linux.";
  }
  try {
    if (lstatSync(file, { throwIfNoEntry: false })) return "The CSV name is already in use.";
    // A writable mount may reject hard links. Find out before the trial
    // consumes a slot and revokes access to the only copy of the report.
    const probe = `.save-csv-${randomUUID()}.tmp`;
    const link = `.save-csv-${randomUUID()}.tmp`;
    const fd = openSync(probe, "wx", 0o600);
    try {
      closeSync(fd);
      linkSync(probe, link);
      unlinkSync(link); // Only after our exclusive link succeeded.
    } finally {
      unlinkSync(probe);
    }
    if (lstatSync(file, { throwIfNoEntry: false })) return "The CSV name is already in use.";
  } catch {
    return "Cannot verify CSV saving here. Check for .save-csv-*.tmp files and use a private directory with local hard links.";
  }
}

function saveDownload(file, csv) {
  const temp = `.save-csv-${randomUUID()}.tmp`;
  const fd = openSync(temp, "wx", 0o600);
  try {
    try {
      writeFileSync(fd, csv);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    linkSync(temp, file);
  } finally {
    try {
      unlinkSync(temp);
    } catch {
      console.error("A private .save-csv-*.tmp file may remain in this directory.");
    }
  }
}

async function hostedSample(output) {
  const problem = output && csvDestinationError(output);
  if (problem) {
    console.error(problem + " No request was sent.");
    process.exitCode = 1;
    return;
  }
  let hosted, result;
  try {
    // Import only after checking all arguments and the destination.
    hosted = await import("./hosted-export.mjs");
    const options = { progress: hosted.terminalProgress };
    result = output
      ? await hosted.runFreeSampleWithCsv(options)
      : { receipt: await hosted.runFreeSample(options) };
  } catch (error) {
    console.error(hosted
      ? hosted.failureMessage(error, { workerCli: true })
      : "Could not load the hosted sample. No request was sent.");
    process.exitCode = 1;
    return;
  }

  // Finish writing the hosted receipt before a local save can be interrupted.
  // A closed output pipe must not prevent an approved CSV save.
  try {
    await new Promise((resolve, reject) => {
      process.stdout.once("error", reject);
      process.stdout.write(JSON.stringify(result.receipt, null, 2) + "\n", (error) =>
        error ? reject(error) : resolve());
    });
  } catch {
    console.error("Hosted verification succeeded but the JSON receipt could not be written. Do not rerun.");
    process.exitCode = 1;
  }
  if (output) {
    try {
      saveDownload(output, result.csv);
      console.error("Saved the verified CSV in the current directory.");
    } catch {
      console.error("Hosted verification succeeded but the CSV could not be saved. " +
        "Do not rerun the command. It would open another trial.");
      process.exitCode = 1;
    }
  }
}

// Read the original terminal.mjs ledger (hosted-trial-7958fa36). Never load the
// runtime, the SDK or project code. Local hashes can only catch accidental changes.
function inspectTrial(directory) {
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  const digest = value => hash("sha256", JSON.stringify(value));
  const valid = (value, format) => typeof value === "string" && format.test(value);
  const uid = process.getuid();
  const privateToUser = stat => stat.uid === uid && !(stat.mode & 0o077);

  const root = resolve(directory);
  const file = join(root, "trial.sqlite");
  const folder = lstatSync(root);
  ok(realpathSync(directory) === root && folder.isDirectory() && privateToUser(folder));
  const stat = lstatSync(file);
  ok(stat.isFile() && privateToUser(stat) && stat.nlink === 1 && stat.size <= 512 * 1024);
  // Use a private in-memory copy so SQLite can never write beside the file.
  // Require a settled rollback-mode ledger from the terminal.
  const bytes = readFileSync(file);
  ok(bytes[18] === 1 && bytes[19] === 1);
  for (const suffix of ["-journal", "-wal", "-shm"]) {
    ok(!lstatSync(file + suffix, { throwIfNoEntry: false }));
  }
  const after = lstatSync(file);
  ok(stat.dev === after.dev && stat.ino === after.ino && stat.ctimeMs === after.ctimeMs);

  const db = new DatabaseSync(":memory:");
  let body;
  try {
    db.deserialize(bytes);
    db.exec("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON");
    const schema = db.prepare("SELECT sql FROM sqlite_schema WHERE type='table' AND name='trial'").get();
    ok(schema?.sql === "CREATE TABLE trial (slot INTEGER PRIMARY KEY CHECK(slot=1), body TEXT NOT NULL) STRICT");
    body = db.prepare("SELECT body FROM trial WHERE slot=1").get().body;
  } finally {
    db.close();
  }

  const row = JSON.parse(body);
  const { status, plan, reviewSha256, runId, createdAt, binding } = row;
  const { scope } = plan;
  ok(JSON.stringify(row) === body && plan.owner === "uid-" + uid && digest(plan) === reviewSha256);
  ok(scope.baseUrl === "https://primitivesystems.dev" && scope.environment === "development" &&
    scope.backend === "aws" && valid(scope.workspaceId, /^ws_[0-9a-f]{32}$/) &&
    valid(scope.projectId, /^prj_[0-9a-f]{32}$/) && valid(scope.versionId, /^ver_[0-9a-f]{32}$/));
  ok(valid(plan.id, /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/) && valid(scope.name, /^[a-z][a-z0-9-]{0,30}$/) &&
    scope.name !== "calculation" && (plan.inputEnvelope === undefined || plan.inputEnvelope === "items") &&
    [scope.digest, plan.inputSha256, plan.resultSha256].every(value => valid(value, /^[0-9a-f]{64}$/)));
  const { timeoutSeconds, maxAttempts, reservedSeconds, maxCreditMicroUsd } = scope;
  ok(Number.isSafeInteger(timeoutSeconds) && timeoutSeconds >= 30 && timeoutSeconds <= 3600 &&
    maxAttempts === 1 && reservedSeconds === timeoutSeconds + 60 && maxCreditMicroUsd === reservedSeconds * 100);
  ok(valid(plan.key, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/));
  ok(status === "unknown" || !Object.hasOwn(row, "reconcileId"));
  const summary = { mode: "local", recordedStatus: status, hostedResult: "unverified" };
  if (status === "accepted") {
    ok(valid(runId, /^run_[0-9a-f]{32}$/) && typeof createdAt === "string" && Number.isFinite(Date.parse(createdAt)));
    ok(binding === digest([reviewSha256, runId, createdAt]));
    summary.runId = runId;
  } else {
    // An unknown submission may have a reconcileId. It isn't a receipt.
    ok((status === "prepared" || status === "unknown") && !Object.hasOwn(row, "runId") &&
      !Object.hasOwn(row, "binding") && !Object.hasOwn(row, "createdAt"));
    process.exitCode = 1;
  }
  console.log(JSON.stringify(summary));
}

const trials = new Map([
  ["--check-entry", { file: "check-entry.mjs", count: 1, flags: ["--experimental-vm-modules"] }],
  ["--stage-job", { file: "stage.mjs", count: 3 }],
  ["--check-stage", { file: "stage.mjs", count: 3, keepCommand: true }],
  ["--compare-job", { file: "replay.mjs", count: 1 }],
  ["--check-preview", { file: "check-preview.mjs", count: 3 }],
  ["--trial-settings", { file: "check-preview.mjs", count: 3, keepCommand: true }],
]);
const args = process.argv.slice(2);
// Accept this flag only at the end. Anywhere else, it fails the checks below.
const separate = args.at(-1) === "--separate-state";
if (separate) args.pop();
const runtimeError = workerRuntimeError();
const example = args.length === 2 && args[0] === "--init" && args[1] === "--example";
const forecast = args.length === 2 && args[0] === "--init" && args[1] === "--forecast";
const framework = args.length === 3 && ["--tanstack", "--nextjs"].includes(args[2]) && args[2].slice(2);
const appReport = args.length === 4 && args[2] === "--report" && !args[3].startsWith("-");
const postgres = !separate && (args.length === 2 || framework || appReport) && args[0] === "--init" && args[1] === "--postgres";
const label = /^[a-z0-9][a-z0-9-]{0,31}$/;
const named = args.length === 5 && args[3] === "--name" && label.test(args[4]);
const custom = args[0] === "--init" && args[1] === "--from" &&
  (args.length === 3 || named) && !args[2].startsWith("-");
const timing = args[0] === "--try-function" && args[2] === "--run-trusted" && args[3] === "--timing";
if (timing) args.splice(3, 1);
const trying = args[0] === "--try-function" && args[1] && !args[1].startsWith("-") &&
  (args.length === 2 || (args[2] === "--run-trusted" && (args.length === 3 ||
    (args.length === 5 && args[3] === "--timeout-ms" && /^[1-9]\d{0,6}$/.test(args[4]) && Number(args[4]) <= 3_600_000))));
const placing = args[0] === "--where";
const sizing = args[0] === "--size";
const trial = trials.get(args[0]);
const inspect = args[0] === "--inspect-trial" && args.length === 2 && args[1] && !args[1].startsWith("-");
const saveCsv = args.length === 3 && args[0] === "--run-free-sample" && args[1] === "--save-csv" &&
  /^[A-Za-z0-9][A-Za-z0-9._-]{0,123}\.csv$/.test(args[2]);
const simple = saveCsv || inspect || !args.length || (args.length === 1 &&
  ["--json", "--check-input", "--init", "--run-free-sample", "--help"].includes(args[0]));
// Dispatch only complete flag pairs, in order. Each command checks its own limits.
function trialArguments({ count }) {
  const [command, ...values] = args;
  if (command === "--check-entry" && values[0] === "--name") return values.length === 2 && label.test(values[1]);
  if (command === "--check-entry" && !values.length) return true;
  if (values.length < count || values.slice(0, count).some(value => !value || value.startsWith("-"))) return false;
  const extra = values.slice(count);
  if (command === "--trial-settings") {
    return extra[0] === "--max-credit-micro-usd" &&
      (extra.length === 2 || (extra.length === 3 && extra[2] === "--terminal"));
  }
  if (["--stage-job", "--check-stage"].includes(command) && extra[0] === "--name" && extra.length >= 2 && label.test(extra[1])) {
    extra.splice(0, 2);
  }
  if (command !== "--check-entry" && extra[0] === "--timeout-seconds" && extra.length >= 2) extra.splice(0, 2);
  if (command === "--check-preview" && extra.length === 4 && extra[2] === "--development-project") extra.splice(2);
  return !extra.length || (command === "--check-preview" && extra.length === 2 && extra[0] === "--max-credit-micro-usd");
}
const validTrial = trial && trialArguments(trial);
if (!custom && !example && !forecast && !postgres && (separate || (!simple && !validTrial && !sizing && !placing && !trying))) {
  console.error(`Unexpected arguments. Run primitive-first-worker --help for examples.\n\n${usage.split("\n", 1)[0]}`);
  process.exitCode = 2;
} else if (runtimeError && args[0] !== "--help") {
  console.error(runtimeError);
  process.exitCode = 1;
} else if ((saveCsv || trial || trying || inspect || args[0] === "--init") && npmChangedDirectory()) {
  console.error("npm changed directories. Retry from the intended directory with npm exec --workspaces=false.");
  process.exitCode = 1;
} else if (trying) {
  const { tryFunction } = await import("./try-function.mjs");
  await tryFunction(args[1], args[2] === "--run-trusted", Number(args[4] ?? 30_000), timing);
} else if (inspect) {
  try {
    inspectTrial(args[1]);
  } catch {
    console.error("Could not inspect the original private trial records. Keep the files. Do not submit again.");
    process.exitCode = 1;
  }
} else if (trial) {
  const file = fileURLToPath(new URL("./bring-a-job/" + trial.file, import.meta.url));
  const values = trial.keepCommand ? args : args.slice(1);
  const child = spawnSync(process.execPath, [...(trial.flags ?? []), file, ...values], { stdio: "inherit", env: {} });
  if (child.status === null) console.error("Could not complete the local job command.");
  process.exitCode = child.status ?? 1;
} else if (placing || sizing) {
  const plan = placing
    ? (await import("../worker-pilot/where.mjs")).runPlacement
    : (await import("../worker-pilot/size.mjs")).runSizing;
  try {
    console.log(JSON.stringify(await plan(args.slice(1))));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
} else if (args[0] === "--check-input") {
  try {
    const result = await checkStdinSample();
    console.log(JSON.stringify(result));
    if (!result.ok) process.exitCode = 1;
  } catch {
    console.log(JSON.stringify({ ok: false, error: { code: "read", message: "Could not check stdin." } }));
    process.exitCode = 1;
  }
} else if (args[0] === "--init") {
  const directory = named ? `first-job-${args[4]}` : "first-job";
  try {
    if (postgres && appReport) {
      const { installReport } = await import("./postgres-report/install.mjs");
      installReport(args[3]);
    } else if (postgres) installPostgres(framework);
    else if (forecast) await installForecast(separate);
    else await installStarter(args[2], directory, example, separate);
  } catch (error) {
    if (error.code === "EEXIST" && postgres) {
      console.error("postgres-worker already exists. Keep it intact and choose another working directory.");
    } else if (postgres && appReport) {
      console.error("Check ./path/to/report.mts#exportName, the regular file (256 KiB max) and any partial files in postgres-worker/.");
    } else if (error.code === "EEXIST" && (example || forecast)) {
      console.error(`${example ? "invoice" : "forecast"}-worker already exists. A new directory starts a separate queue. ` +
        "For a lost reply, use confirm on your original trusted worker with the same ID and input bytes.");
    } else if (error.code === "EEXIST") {
      console.error(custom
        ? `${directory} already exists. To recover a request, keep its original queue, ID and input bytes. ` +
          `Only for a new queue, choose an unused label with ${namedOptions("LABEL", separate)}.`
        : "first-export already exists. " + csvRecovery);
    } else {
      console.error(custom
        ? `Could not create ${directory}. Check the relative path, file and export name, then inspect any partial files.`
        : "Could not create the starter. Check the package and directory for missing or partial files.");
    }
    process.exitCode = 1;
  }
} else if (args[0] === "--help") {
  console.log(usage);
} else if (args[0] === "--run-free-sample") {
  await hostedSample(saveCsv ? args[2] : undefined);
} else {
  try {
    const cases = [runCase("same", [], 1), runCase("changed", ["--duplicate"], 2)];
    if (args[0] === "--json") {
      console.log(JSON.stringify({ schemaVersion: 1, exercise: "first-worker", csvsEqual: true, cases }));
    } else {
      console.log(`Both retries produce identical CSVs. Count the saved records.

  Same request ID on retry       1 record
  Changed request ID on retry    2 records

The worker stopped after saving and before acknowledging, so it was retried.
Reusing the original request ID let the database reject a second write.

A local queue needs one private disk that survives restarts, shared by the app
and worker. A serverless app's disk is disposable and can lose the queue.
Keep a workload local if a worker you already run meets its deadline.
To keep a runnable SQLite worker, run this command again with --init.

No persistent host? The optional --run-free-sample runs a fixed 200-row
export on Primitive. It needs network access and explicit approval.
Read --help before using shared capacity.

See ${guide}`);
    }
  } catch (error) {
    console.error(`No finding to report. ${error.message}
This exercise needs a writable temporary directory and Node 24.24+ on 24.x or 26.15.1+ on 26.x. You are running ${process.version}.`);
    process.exitCode = 1;
  }
}
