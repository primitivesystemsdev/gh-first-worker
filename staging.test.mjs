// Offline tests for stage, compare, check-preview and trial-settings routing. Preview records are synthetic.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { hash } from "node:crypto";
import {
  appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const extension = join(root, "gh-first-worker");
const time = "--timeout-seconds";
const cap = "--max-credit-micro-usd";
const projectFlag = "--development-project";
const projectId = "prj_" + "c".repeat(32);
const job = "invoice-total";
const folder = "staged review";
const jobFiles = ["jobs/calculation.ts", `jobs/${job}.json`, `jobs/${job}.ts`];

function run(script, args, { cwd, input = "", status = 0, nodeFlags = [] }) {
  const child = spawnSync(process.execPath, [...nodeFlags, script, ...args], {
    cwd, env: {}, input, encoding: "utf8", timeout: 30_000,
  });
  assert.ifError(child.error);
  assert.equal(child.status, status, `${JSON.stringify(args)}\n${child.stderr}`);
  return child;
}

function temporary(t) {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), "gh first worker ")));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

// Use the real extension and vendored package to finish one local invoice.
function completedInvoice(t) {
  const parent = temporary(t);
  run(extension, ["invoice"], { cwd: parent });
  const app = join(parent, "invoice-worker");
  const sample = readFileSync(join(app, "sample.json"), "utf8");
  for (const action of ["request", "work-checked"]) {
    run("first-job/worker.mjs", [action, "demo-1"], { cwd: app, input: sample });
  }
  return {
    app, sample,
    stage: (options = [], expected = {}) =>
      run(extension, ["stage", "demo-1", job, folder, ...options], { cwd: app, input: sample, ...expected }),
    compare: (options = [], expected = {}) =>
      run(extension, ["compare", folder, ...options], { cwd: app, input: sample, ...expected }),
    check: (options = [], expected = {}) =>
      run(extension, ["check-preview", folder, "validate.json", "preview.json", ...options], { cwd: app, ...expected }),
  };
}

// Stand in for saved validate and deploy --dry-run output for the staged files.
function savePreviews(app, timeoutSeconds) {
  const files = jobFiles.map(file => {
    const data = readFileSync(join(app, folder, file));
    return { file, bytes: data.length, digest: hash("sha256", data) };
  });
  const shared = {
    schemaVersion: 1, status: "preview", mode: "offline", backend: "local-process",
    name: job, entry: `jobs/${job}.ts`, timeoutSeconds, maxAttempts: 1,
    bytes: 986, digest: "a".repeat(64), bodyHash: "b".repeat(64), files,
    target: { baseUrl: null, projectId: null, environment: null },
    priceRevision: "usage-usd-1", reservedSeconds: timeoutSeconds + 60,
    maxCreditMicroUsd: (timeoutSeconds + 60) * 100, maxIncrementalMicroUsd: 0,
  };
  for (const [file, operation, planId, observedAt] of [
    ["validate.json", "validate", "plan_1", "2026-01-01T00:00:00Z"],
    ["preview.json", "deploy", "plan_2", "2026-01-02T00:00:00Z"],
  ]) writeFileSync(join(app, file), JSON.stringify({ ...shared, operation, planId, observedAt }));
}

const matched = { mode: "local", matchesSavedResult: true, job };

test("stage, compare and check a completed invoice", t => {
  const { app, sample, stage, compare, check } = completedInvoice(t);
  const staged = join(app, folder);
  // One different byte, but the same JSON value and length.
  const changed = sample.replace(", ", ",\n");
  assert.notEqual(changed, sample);
  assert.deepEqual(JSON.parse(changed), JSON.parse(sample));

  stage([], { input: changed, status: 1 });
  assert(!existsSync(staged));
  const guidance = stage().stdout;
  assert.match(guidance, /Staged jobs\/invoice-total\.ts locally/);
  assert.match(guidance, /gh first-worker compare.*original array/);
  assert.doesNotMatch(guidance, /--compare-job/);
  assert.deepEqual(readFileSync(join(staged, "jobs/calculation.ts")), readFileSync(join(app, "report.mts")));

  const contents = () => ["comparison.json", "package.json", ...jobFiles].map(file => readFileSync(join(staged, file), "utf8"));
  const before = contents();
  const verify = (directory, opts = {}) =>
    run(extension, ["check-stage", "demo-1", job, directory], { cwd: app, input: sample, ...opts });
  assert.match(verify(folder).stdout, /Match.*5 files/);
  assert.equal(verify(folder, { input: changed, status: 1 }).stdout, "");
  verify("missing", { status: 1 });
  assert(!existsSync(join(app, "missing")));
  stage([], { status: 1 });
  assert.deepEqual(contents(), before);

  assert.equal(compare([], { input: changed, status: 1 }).stdout, "");
  assert.deepEqual(JSON.parse(compare().stdout), matched);

  savePreviews(app, 30);
  const checked = check().stdout;
  assert.match(checked, /Both offline previews match the 3 staged files for invoice-total/);
  assert.match(checked, /does not approve or start a deployment/);
  assert.match(check([cap, "9000"]).stdout, /your limit of 9000 micro-USD/);
  assert.match(check([cap, "8999"], { status: 1 }).stderr, /exceeds --max-credit/);

  // An edit after the previews were saved makes both of them stale.
  appendFileSync(join(staged, "jobs/calculation.ts"), "// Edited later.\n");
  assert.match(verify(folder, { status: 1 }).stderr, /jobs\/calculation\.ts/);
  const stale = check([], { status: 1 });
  assert.equal(stale.stdout, "");
  for (const label of ["VALIDATE_JSON", "PREVIEW_JSON"]) {
    assert.match(stale.stderr, new RegExp(`calculation\\.ts does not match ${label}`));
  }
});

test("compare rejects an absent directory even when the shortened path matches", t => {
  const { app, sample, stage, compare } = completedInvoice(t);
  stage();
  const missing = run(extension, ["compare", "missing/../" + folder], {
    cwd: app, input: sample, status: 1,
  });
  assert.equal(missing.stdout, "");
  assert.match(missing.stderr, /Missing or ambiguous review directory\. No job ran/);
  assert.deepEqual(JSON.parse(compare().stdout), matched);
});

test("stage leaves a report with a runtime import in the original queue", t => {
  const { app, sample, stage } = completedInvoice(t);
  const options = ["--name", "team"];
  writeFileSync(join(app, "total.mts"), "export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);\n");
  writeFileSync(join(app, "team.mts"), `import { sum } from "./total.mts";
export function report(xs: number[]) { return { total: sum(xs) }; }
`);
  run(extension, ["init", "./team.mts#report", ...options], { cwd: app });
  const worker = action => run("first-job-team/worker.mjs", [action, "demo-1"], { cwd: app, input: sample });
  worker("request");
  worker("work-checked");
  const refused = stage(options, { status: 1 });
  assert.match(refused.stderr, /Runtime import.*relative file/);
  assert.match(refused.stderr, /No review directory was created.*first-job-team/);
  assert(!existsSync(join(app, folder)));
  assert.deepEqual(JSON.parse(worker("result-checked").stdout), { total: 250 });
});

test("compare keeps a local match but flags answers unsuitable for the hosted trial", t => {
  for (const [answer, issue] of [
    [null, "null-result"],
    [{ artifactId: "private-label" }, "artifact-reference"],
    [false, undefined],
  ]) {
    const cwd = temporary(t);
    const input = '{"month":"2026-11"}\n';
    writeFileSync(join(cwd, "report.mts"), `export function report() { return ${JSON.stringify(answer)}; }\n`);
    run(extension, ["init", "./report.mts#report"], { cwd });
    const worker = "first-job/worker.mjs";
    run(worker, ["request", "report-1"], { cwd, input });
    run(worker, ["work-checked", "report-1"], { cwd, input });
    const database = join(cwd, "first-job/requests.sqlite");
    const before = readFileSync(database);
    run(extension, ["stage", "report-1", job, folder], { cwd, input });
    const { stdout, stderr } = run(extension, ["compare", folder], { cwd, input });
    assert.deepEqual(JSON.parse(stdout), issue ? { ...matched, hostedTrialIssue: issue } : matched);
    if (issue) assert.match(stderr, /Stop before building or uploading/);
    else assert.doesNotMatch(stderr, /Local match only/);
    assert.doesNotMatch(stdout + stderr, /private-label/);
    assert.deepEqual(readFileSync(database), before);
  }
});

test("compare the saved warehouse pick list using the original JSON bytes", t => {
  const cwd = temporary(t);
  copyFileSync(join(root, "examples/pick-route.mts"), join(cwd, "pick-route.mts"));
  const input = '["C05","A12","C04","D08","A12"]\n';
  run(extension, ["init", "./pick-route.mts#pickRoute"], { cwd });
  const worker = action => run("first-job/worker.mjs", [action, "pick-1"], { cwd, input });
  worker("request");
  worker("work-checked");
  assert.deepEqual(JSON.parse(worker("result-checked").stdout), { lines: 5, asListed: 12, byAisle: 8 });

  const database = join(cwd, "first-job/requests.sqlite");
  const before = readFileSync(database);
  const stage = ["stage", "pick-1", "picking", folder];
  run(extension, stage, { cwd, input: input.trimEnd(), status: 1 });
  assert(!existsSync(join(cwd, folder)));
  run(extension, stage, { cwd, input });
  const { inputSchema } = JSON.parse(readFileSync(join(cwd, folder, "jobs/picking.json")));
  assert.deepEqual(inputSchema.properties.items.items, { type: "string", minLength: 1, maxLength: 100 });
  const compared = run(extension, ["compare", folder], { cwd, input });
  assert.deepEqual(JSON.parse(compared.stdout), { ...matched, job: "picking" });
  assert.deepEqual(readFileSync(database), before);
});

test("compare orders only for the original date range, even if the total is unchanged", t => {
  const cwd = temporary(t);
  writeFileSync(join(cwd, "orders.mts"), `
    export function total({ period, orders }) {
      return orders.filter(o => o.day >= period.from && o.day < period.to).reduce((n, o) => n + o.cents, 0);
    }
  `);
  const input = '{"period":{"from":"2026-11-01","to":"2026-12-01"},"orders":[{"day":"2026-11-07","cents":1250}]}\n';
  run(extension, ["init", "./orders.mts#total"], { cwd });
  for (const action of ["request", "work-checked"]) {
    run("first-job/worker.mjs", [action, "november"], { cwd, input });
  }
  const stage = ["stage", "november", "measure", folder, time, "120"];
  const changed = { cwd, input: input.replace("11-01", "11-02"), status: 1 };
  const receipt = run("first-job/worker.mjs", ["confirm", "november"], { cwd, input: changed.input });
  assert.deepEqual(JSON.parse(receipt.stdout), { id: "november", status: "conflict" });
  run(extension, stage, changed);
  assert(!existsSync(join(cwd, folder)));
  run(extension, stage, { cwd, input });
  const compare = ["compare", folder, time, "120"];
  run(extension, compare, changed);
  assert.deepEqual(JSON.parse(run(extension, compare, { cwd, input }).stdout), { ...matched, job: "measure" });
});

test("use the staged timeout for comparison and preview checks", t => {
  const { app, stage, compare, check } = completedInvoice(t);
  const limit = [time, "900"];
  stage(limit);
  assert.equal(JSON.parse(readFileSync(join(app, folder, `jobs/${job}.json`))).timeoutSeconds, 900);
  assert.match(compare([], { status: 1 }).stderr, /same --timeout-seconds value/);
  assert.deepEqual(JSON.parse(compare(limit).stdout), matched);

  savePreviews(app, 900);
  assert.match(check([...limit, cap, "96000"]).stdout, /show 900 seconds and 1 attempt/);
  assert.match(check([...limit, cap, "95999"], { status: 1 }).stderr, /exceeds --max-credit/);
  assert.match(check([], { status: 1 }).stderr, /timeoutSeconds 30/);
  check(limit, { status: 2 }); // Above 30 seconds, the package also requires a credit limit.
});

test("trial-settings checks the saved invoice with the packaged worker", t => {
  const { app, sample, stage, compare } = completedInvoice(t);
  const timeout = [time, "300"];
  stage(timeout);
  assert.deepEqual(JSON.parse(compare(timeout).stdout), matched);
  savePreviews(app, 300);
  renameSync(join(app, folder), join(app, "review"));
  const records = join(app, "private records");
  mkdirSync(records, { mode: 0o700 });
  copyFileSync(join(app, "review/comparison.json"), join(records, "comparison.json"));
  const result = run("first-job/worker.mjs", ["result-checked", "demo-1"], { cwd: app, input: sample });
  writeFileSync(join(records, "result.json"), result.stdout);

  const args = ["trial-settings", ".", records, "sample.json", cap, "36001"];
  const rejected = values => run(extension, values, { cwd: app, status: 1 });
  assert.match(rejected(args).stderr, /120 seconds/);
  args.push("--terminal");
  assert.match(rejected(args.with(5, "0")).stderr, /exceeds/);
  const checked = run(extension, args, { cwd: app, input: "ignored" });
  assert.deepEqual([checked.stdout, checked.stderr], [`${job} 300 36000\n`, ""]);
  const answer = join(records, "result.json");
  const formatted = JSON.stringify(JSON.parse(result.stdout), null, 2) + "\n";
  writeFileSync(answer, formatted);
  const changed = rejected(args);
  assert.equal(changed.stdout, "");
  assert.match(changed.stderr, /result\.json.*result-checked/);
  assert.equal(readFileSync(answer, "utf8"), formatted);
  writeFileSync(answer, result.stdout);
  appendFileSync(join(app, "sample.json"), " ");
  assert.equal(rejected(args).stdout, "");
  assert(!existsSync(join(records, "trial.sqlite")));
});

test("check-preview can check just the deploy destination without printing IDs", t => {
  const { app, stage, check } = completedInvoice(t);
  const options = [time, "120", cap, "18000"];
  const guarded = [...options, projectFlag, projectId];
  stage(options.slice(0, 2));
  savePreviews(app, 120);
  const path = join(app, "preview.json");
  const preview = JSON.parse(readFileSync(path));
  const original = check(options);
  assert.equal(original.stderr, "");
  const target = { baseUrl: "https://primitivesystems.dev", environment: "development", projectId };
  const planId = "plan_" + "a".repeat(32);
  const save = changes => writeFileSync(path, JSON.stringify({ ...preview, target, planId, ...changes }));
  save({});
  const result = check(guarded);
  assert.equal(result.stdout, original.stdout);
  assert.match(result.stderr, /saved preview targets the specified development project/);
  assert.doesNotMatch(result.stdout + result.stderr, /(?:prj|plan)_\w/);
  assert.match(check([...options.slice(0, 3), "17999", projectFlag, projectId], { status: 1 }).stderr,
    /exceeds --max-credit/);

  for (const changes of [
    { target: undefined }, { target: preview.target }, { target: { ...target, projectId: "prj_" + "b".repeat(32) } },
    { target: { ...target, environment: "production" } }, { target: { ...target, baseUrl: "https://not-printed.invalid" } },
    { planId: undefined }, { planId: "plan_" + "A".repeat(32) },
  ]) {
    save(changes);
    const failed = check(guarded, { status: 1 });
    assert.equal(failed.stdout, "");
    assert.match(failed.stderr, /PREVIEW_JSON/);
    assert.doesNotMatch(failed.stderr, /(?:prj|plan)_\w|not-printed|specified development project/);
  }
});

test("stage only the selected worker when two revisions share an ID and input", t => {
  const { app, sample, stage, compare } = completedInvoice(t);
  const entry = join(root, "vendor/first-worker/examples/first-worker.mjs");
  const options = ["--name", "v2"];
  const source = "export function largest(cents: number[]) { return { largest: Math.max(...cents) }; }\n";
  writeFileSync(join(app, "largest.mts"), source);
  run(entry, ["--init", "--from", "./largest.mts#largest", ...options], { cwd: app });
  const invoke = (dir, action) =>
    run(dir + "/worker.mjs", [action, "demo-1"], { cwd: app, input: sample }).stdout;
  invoke("first-job-v2", "request"); // Discard the receipt. Reopen in another process.
  assert.deepEqual(JSON.parse(invoke("first-job-v2", "confirm")), { id: "demo-1", status: "pending" });
  assert.equal(JSON.parse(invoke("first-job", "confirm")).status, "succeeded");
  // A completed default job is no substitute for a pending named one.
  assert.match(stage(options, { status: 1 }).stderr, /first-job-v2/);
  assert(!existsSync(join(app, folder)));
  invoke("first-job-v2", "work-checked");
  const prior = JSON.parse(invoke("first-job", "confirm"));
  const selected = JSON.parse(invoke("first-job-v2", "confirm"));
  assert.notEqual(prior.sha256, selected.sha256);
  assert.deepEqual(JSON.parse(invoke("first-job-v2", "result-checked")), { largest: Math.max(...JSON.parse(sample)) });

  // Both comparisons can pass. The choice of worker is made at stage, not compare.
  const args = { cwd: app, input: sample };
  run(extension, ["stage", "demo-1", job, "default-review"], args);
  assert.equal(JSON.parse(readFileSync(join(app, "default-review/comparison.json"))).resultSha256, prior.sha256);
  assert.deepEqual(JSON.parse(run(extension, ["compare", "default-review"], args).stdout), matched);

  const limit = [time, "60"];
  assert.match(stage([...options, ...limit]).stdout, /first-job-v2/);
  const staged = join(app, folder);
  assert.equal(readFileSync(join(staged, "jobs/calculation.ts"), "utf8"), source);
  assert.equal(JSON.parse(readFileSync(join(staged, "comparison.json"))).resultSha256, selected.sha256);
  // Recover a lost stage reply with the original label and timeout, before running the copy.
  const verify = ["check-stage", "demo-1", job, folder];
  run(extension, [...verify, ...limit], { ...args, status: 1 });
  run(extension, [...verify, ...options], { ...args, status: 1 });
  assert.match(run(extension, [...verify, ...options, ...limit], args).stdout, /Match.*first-job-v2/);
  assert.deepEqual(JSON.parse(compare(limit).stdout), matched);
  assert.deepEqual(JSON.parse(invoke("first-job", "confirm")), prior);
  assert.deepEqual(JSON.parse(invoke("first-job-v2", "confirm")), selected);
});

const stageArgs = ["stage", "demo-1", job, "new review"];
const compareArgs = ["compare", folder];
const checkArgs = ["check-preview", folder, "validate.json", "preview.json"];
const checkStageArgs = stageArgs.with(0, "check-stage");
const commands = [stageArgs, checkStageArgs, compareArgs, checkArgs];
const trialArgs = ["trial-settings", "private scratch", "private records", "sample.json"];

// Copy only the extension. The stub replaces the package, so no real mode can start.
function stubbed(t) {
  const directory = temporary(t);
  const script = join(directory, "gh-first-worker");
  const examples = join(directory, "vendor/first-worker/examples");
  copyFileSync(extension, script);
  mkdirSync(examples, { recursive: true });
  writeFileSync(join(examples, "first-worker.mjs"), `
    import { readFileSync, writeFileSync } from "node:fs";
    writeFileSync(new URL("./launched", import.meta.url), "");
    const report = { args: process.argv.slice(2), stdin: readFileSync(0, "utf8"), leaked: ["LEAK_CHECK", "GH_TOKEN", "JOBS_API_KEY"].some(key => key in process.env) };
    console.log(JSON.stringify(report));
    console.error("package stderr");
    process.exitCode = 7;
  `);
  // The read-only stage entry point gets the same stream and argument checks.
  mkdirSync(join(examples, "bring-a-job"));
  writeFileSync(join(examples, "bring-a-job", "stage.mjs"), 'import "../first-worker.mjs";');
  // Set a variable inside the extension process to show that its child does not inherit it.
  const nodeFlags = ["--import", 'data:text/javascript,process.env.LEAK_CHECK=process.env.GH_TOKEN=process.env.JOBS_API_KEY="synthetic"'];
  return {
    launched: () => existsSync(join(examples, "launched")),
    call: (args, status) => run(script, args, { cwd: directory, input: "original bytes\n", status, nodeFlags }),
  };
}

test("map each command to one package flag with its streams and exit code", t => {
  const { call, launched } = stubbed(t);
  const timeouts = [[], [time, "30"], [time, "3600"]];
  for (const [command, flag, stdin, options] of [
    [stageArgs, "--stage-job", "original bytes\n", [...timeouts, ["--name", "v2"], ["--name", "v2", time, "60"]]],
    [checkStageArgs, "--check-stage", "original bytes\n", [...timeouts, ["--name", "v2"], ["--name", "v2", time, "60"]]],
    [compareArgs, "--compare-job", "original bytes\n", timeouts],
    [checkArgs, "--check-preview", "", [
      [], [time, "30"], [cap, "0"], [time, "3600", cap, "9007199254740991"],
      [cap, "9000", projectFlag, projectId], [time, "120", cap, "18000", projectFlag, projectId],
    ]],
    [trialArgs, "--trial-settings", "", [
      [cap, "0"], [cap, "1"], [cap, "9007199254740991"], [cap, "18000", "--terminal"],
    ]],
  ]) {
    for (const extra of options) {
      const child = call([...command, ...extra], 7);
      assert.deepEqual(JSON.parse(child.stdout), { args: [flag, ...command.slice(1), ...extra], stdin, leaked: false });
      assert.match(child.stderr, /package stderr/);
    }
  }
  assert(launched());
});

test("trial-settings rejects malformed or repeated arguments before starting the package", t => {
  const { call, launched } = stubbed(t);
  const valid = [...trialArgs, cap, "1"];
  const badLimits = ["", "-1", "+1", "01", "1.5", "1e3", "1\n", "9007199254740992"];
  for (const args of [
    ...[1, 2, 3].flatMap(index => [valid.toSpliced(index, 1), valid.with(index, ""), valid.with(index, "-x")]),
    ...[[], [cap], [`${cap}=1`], ["--terminal"], ["--terminal", cap, "1"], [time, "60", cap, "1"],
      ...badLimits.map(value => [cap, value])].map(ending => [...trialArgs, ...ending]),
    ...[["extra"], [""], [cap, "1"], ["--terminal=true"], ["--terminal", "--terminal"], ["--terminal", "extra"],
      ["--terminal", cap, "1"], [time, "60"], ["--name", "v2"], [projectFlag, projectId],
    ].map(ending => [...valid, ...ending]),
    ["trial-settings", cap, "1", ...trialArgs.slice(1)], ["--trial-settings", ...valid.slice(1)],
    [...checkArgs, cap, "1", "--terminal"],
  ]) {
    const result = call(args, 2);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /^Unsupported arguments\./);
    assert(!launched(), `Started the package for ${JSON.stringify(args)}`);
  }
});

test("reject other arguments before starting the package", t => {
  const { call, launched } = stubbed(t);
  const badTimeouts = ["", "29", "3601", "060", "+60", "60.0", "6e1", " 60", "60\n"];
  const badLimits = ["", "-1", "+1", "01", "1.5", "1e3", "1\n", "9007199254740992"];
  const badEndings = [
    ["extra"], [time], [`${time}=60`], ["--timeout", "60"], [time, "60", time, "60"], [time, "60", "extra"],
    ["--separate-state"], ["--vscode"], [time, "60", "--separate-state"], [time, "60", "--vscode"],
    ["--json"], ["--run-free-sample"], ...badTimeouts.map(value => [time, value]),
  ];
  const rejected = [
    ...commands.flatMap(command => [
      command.slice(0, -1),
      [command[0], time, "60", ...command.slice(1)],
      ...command.slice(1).flatMap((_, index) => ["", "-x"].map(value => command.with(index + 1, value))),
      ...badEndings.map(ending => [...command, ...ending]),
    ]),
    [...checkStageArgs, "--name"], [...checkStageArgs, time, "60", "--name", "v2"],
    [...stageArgs, "--name"], [...stageArgs, "--name", "v2", "--name", "v3"],
    [...stageArgs, time, "60", "--name", "v2"],
    ...["", "-v2", "../v2", "V2", "a".repeat(33)].map(label => [...stageArgs, "--name", label]),
    [...compareArgs, "--name", "v2"], [...checkArgs, "--name", "v2"],
    [...stageArgs, cap, "1"], [...compareArgs, cap, "1"],
    ...[[cap], [`${cap}=1`], [cap, "1", cap, "1"], [cap, "1", time, "60"], ...badLimits.map(value => [cap, value])]
      .map(ending => [...checkArgs, ...ending]),
    ...commands.map(command => [...command, projectFlag, projectId]),
    [...checkArgs, projectFlag, projectId, cap, "1"], [...checkArgs, cap, "1", projectFlag],
    [...checkArgs, cap, "1", projectFlag, projectId, projectFlag, projectId],
    [...checkArgs, cap, "1", projectFlag, projectId, time, "30"],
    ...["", "private-value", projectId.slice(1), projectId.toUpperCase(), projectId + "a", projectId + "\n"]
      .map(value => [...checkArgs, cap, "1", projectFlag, value]),
    // The package's own flags are not extension commands.
    ["--stage-job", ...stageArgs.slice(1)], ["--compare-job", folder], ["--check-preview", ...checkArgs.slice(1)],
  ];
  for (const args of rejected) {
    const result = call(args, 2);
    assert.notEqual(result.stderr, "", JSON.stringify(args));
    assert.doesNotMatch(result.stdout + result.stderr, /private-value|prj_\w/i);
    assert(!launched(), `Started the package for ${JSON.stringify(args)}`);
  }
});
