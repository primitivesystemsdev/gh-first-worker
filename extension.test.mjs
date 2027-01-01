// Run from the repo root with node --test extension.test.mjs.
// Needs vendor/, invoice-tasks.json and an executable gh-first-worker. Uses no network.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { hash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  chmodSync, closeSync, cpSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync,
  readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, relative, resolve, sep } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const root = import.meta.dirname;
const spec = "./src/report.ts#buildReport";
const vendorEntry = "vendor/first-worker/examples/first-worker.mjs";
const billsGuide = /https:\/\/github\.com\/primitivesystemsdev\/examples\/blob\/[a-f0-9]{40}\/examples\/next-postgres\/bills\/README\.md/;
// Put the Node under test first for the shebang. The tokens are synthetic.
const env = {
  PATH: dirname(process.execPath) + delimiter + (process.env.PATH ?? ""),
  GH_TOKEN: "synthetic",
  GITHUB_TOKEN: "synthetic",
  NODE_OPTIONS: "--no-warnings",
};

// Every temporary path contains spaces.
function temp(t) {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), "gh first worker ")));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function exec(command, args, cwd, input = "") {
  return spawnSync(command, args, { cwd, env, input, encoding: "utf8", timeout: 60_000 });
}

function run(cwd, args, extension = root, input = "") {
  return exec(process.execPath, [join(extension, "gh-first-worker"), ...args], cwd, input);
}

function succeeded(result) {
  assert.equal(result.status, 0, String(result.error ?? result.stderr));
  return result.stdout;
}

// Pair the real wrapper with a small vendored entry that the test controls.
function stubExtension(t, source) {
  const directory = temp(t);
  cpSync(join(root, "gh-first-worker"), join(directory, "gh-first-worker"));
  for (const entry of [vendorEntry, "vendor/csv/examples/first-worker.mjs"]) {
    mkdirSync(dirname(join(directory, entry)), { recursive: true });
    if (source !== undefined) writeFileSync(join(directory, entry), source);
  }
  return directory;
}

function stubEditorExtension(t, source) {
  const directory = stubExtension(t, source);
  cpSync(join(root, "invoice-tasks.json"), join(directory, "invoice-tasks.json"));
  return directory;
}

// A vendored entry that creates the files --vscode expects. Tests append their own changes.
function stubProject(t) {
  const app = temp(t);
  succeeded(run(app, ["invoice"]));
  const guide = readFileSync(join(app, "invoice-worker/first-job/README.md"), "utf8");
  return `import { mkdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
mkdirSync("invoice-worker/first-job", { recursive: true });
for (const name of ["report.mts", "sample.json", "first-job/job.json", "first-job/worker.mjs"]) {
  writeFileSync("invoice-worker/" + name, "{}");
}
writeFileSync("invoice-worker/first-job/README.md", ${JSON.stringify(guide)});
`;
}

function addReport(app, source) {
  mkdirSync(join(app, "src"));
  writeFileSync(join(app, "package.json"), '{"private":true,"type":"module"}\n');
  writeFileSync(join(app, "src/report.ts"), source);
}

// List every path with its contents, to show that a command wrote nothing.
function snapshot(directory) {
  return readdirSync(directory, { recursive: true, withFileTypes: true }).map((item) => {
    const path = join(item.parentPath, item.name);
    return [path, item.isFile() ? readFileSync(path, "utf8") : null];
  }).sort();
}

test("help and bad syntax start no child and write nothing", (t) => {
  const extension = stubExtension(t, 'console.log("CHILD STARTED");');
  const cwd = temp(t);
  for (const args of [[], ["--help"]]) {
    const output = succeeded(run(cwd, args, extension));
    for (const text of [
      "gh first-worker --check-input < sample.json",
      "gh first-worker invoice [--vscode]", "invoice-worker/.vscode/tasks.json", "gh first-worker forecast", `gh first-worker init '${spec}'`,
      "gh first-worker csv", "first-export/", "gh first-worker check-csv ID YYYY-MM",
      "gh first-worker check-csv november 2026-11", "Stop writers first.",
      "If restored or unsure of the history, stop on pending.",
      "node worker.mjs work-checked november 2026-11", "If it omits work-checked, stop.",
      "https://github.com/primitivesystemsdev/examples/blob/0ce29e7ed5a92f4c15f442db94c3a0e7b4c6d3b3/docs/first-worker.md#save-a-csv-from-an-older-starter",
      "node save-csv.mjs --check november 2026-11 november.csv", "Never repeat work-next",
      "gh first-worker plan-next-report", "It reads names only", "gh first-worker postgres --nextjs --fit-app",
      "gh first-worker plan-next-report --json", "app/(team)/reports/", "app/(team)/feed.xml/route.ts",
      "gh first-worker postgres [--tanstack | --nextjs]", "These templates stay inactive",
      "gh first-worker postgres --report './bills.mts#buildReport'", "postgres-worker/README.md",
      "postgres-worker/", "never installs pg or connects to a database", "/api/reports in server/route.md",
      "confirm the request is pending", "node demo.mjs work reads them in one query",
      "fixed orders, payments and refunds in a separate queue", "node demo.mjs work-closed-month",
      "invoice-worker/first-job/", "forecast-worker/first-job/", "first-job/state/",
      "24.24+", "26.15.1+", "does not start work",
      "gh first-worker check ['./src/job.ts#report']", "does not evaluate", "does not prove",
      "gh first-worker where [--demo]", "gh first-worker where --demo", "existingQueueMeetsDeadline",
      "gh first-worker size DEADLINE_MS MAX_SLOTS [--demo | --trial-arrivals 0,0,... | --timing-log]", "gh first-worker size 60000 4 < timings.csv",
      "arrivalMs,runMs", "only simulates", "starts no workers", "gh first-worker demo",
      "gh first-worker --init --from './src/report.mts#buildReport' --name LABEL [--separate-state]",
      `gh first-worker try-app '${spec}'`, "[--run-trusted [--timing] [--timeout-ms N]]", "calculationMs",
      `gh first-worker try '${spec}'`, "[--name LABEL] [--separate-state]", "Use the same --name for init and stage", "init creates first-job/",
      "gh first-worker inspect-trial RECORDS_DIRECTORY [--expect-review SHA256]", "This cannot verify the hosted result",
      "TERMINAL.md#read-the-original-records", "Check verifiedCostMicroUsd even on different",
      "gh first-worker stage COMPLETED_ID JOB_NAME NEW_DIRECTORY [--name LABEL]",
      "node first-job-v2/worker.mjs confirm demo-1 < sample.json",
      "node first-job-v2/save-text.mjs demo-1 sample.json report.csv",
      "gh first-worker confirm ID INPUT.json (--default | --name LABEL)",
      "gh first-worker confirm demo-1 sample.json --name v2",
      "gh first-worker check-text ID INPUT.json OUTPUT.csv [--name LABEL]",
      "gh first-worker check-text demo-1 sample.json report.csv --name v2",
      "Do not submit again or guess the folder", "never the queue. Omit --name.", "hostedTrialIssue",
    ]) assert.ok(output.includes(text), text);
    assert.match(output, billsGuide);
    assert.doesNotMatch(output, /node worker\.mjs work november/);
    assert.doesNotMatch(output, /extension omits/);
    assert.doesNotMatch(output, /CHILD STARTED/);
  }
  for (const args of [
    [""], ["-h"], ["--help", "invoice"], ["--init"], ["--json"], ["--run-free-sample"],
    ["confirm"], ["confirm", "id", "in.json"], ["confirm", "id", "in.json", "--name"],
    ["confirm", "id", "in.json", "--name", "../v2"], ["confirm", "id", "../in.json", "--default"],
    ["confirm", "id", "in.json", "--default", "--name", "v2"], ["confirm", "-id", "in.json", "--default"],
    ["check-text"], ["check-text", "demo-1", "in.json"], ["check-text", "-id", "in.json", "a.csv"],
    ["check-text", "a", "../in.json", "a.csv"], ["check-text", "a", "in.json", "../a.csv"],
    ["check-text", "a", "in.json", "a.csv", "--name"], ["check-text", "a", "in.json", "a.csv", "--name", "../v2"],
    ["check-text", "a", "in.json", "a.csv", "--save"], ["check-text", "a", "in.json", "a.json"],
    ["inspect-trial"], ["inspect-trial", ""], ["inspect-trial", "--help"],
    ["inspect-trial", "records", "--use-credit"], ["inspect-trial", "records", "submit"],
    ["inspect-trial", "records", "--expect-review"],
    ...["", "a".repeat(63), "f".repeat(65), "A".repeat(64), "x".repeat(64), "a".repeat(64) + "\n"]
      .map(value => ["inspect-trial", "records", "--expect-review", value]),
    ["inspect-trial", "records", "--expect-review", "a".repeat(64), "--use-credit"],
    ["inspect-trial", "records", "--expect-review", "a".repeat(64), "--expect-review", "a".repeat(64)],
    ["--where"], ["where", ""], ["where", "--demo=true"], ["where", "--demo", "--demo"],
    ["where", "--run-free-sample"], ["where", "--demo", "--init"], ["where", "--separate-state"],
    ["where", "--vscode"], ["where", "--wait"], ["where", "facts.json"], ["demo", "where"],
    ["invoice", "--run-free-sample"], ["invoice", "--separate-state"], ["invoice", "forecast"],
    ["check-csv"], ["check-csv", "november"], ["check-csv", "../id", "2026-11"],
    ["check-csv", "--vscode", "2026-11"], ["check-csv", "november", "2026-13"],
    ["check-csv", "november", "2026-11", "--run"], ["--check-csv", "november", "2026-11"],
    ["--csv"], ["csv", "--check"], ["csv", "work-next"], ["csv", "--run-free-sample"], ["csv", "other-directory"],
    ["plan-next-report", "--nextjs"], ["plan-next-report", "."], ["postgres", "--plan-next-report"],
    ["plan-next-report", "--json", "--fit-app"], ["plan-next-report", "--json", "--json"],
    ["--json", "plan-next-report"], ["plan-next-report", "--json=true"], ["postgres", "--nextjs", "--json"],
    ["--postgres"], ["init", "--postgres"], ["where", "postgres"], ["postgres", "--demo"],
    ["--tanstack"], ["--nextjs", "postgres"], ["init", "--tanstack"], ["postgres", "--nextjs=true"],
    ["postgres", "--tanstack", "--tanstack"], ["postgres", "--nextjs", "--separate-state"],
    ["--fit-app"], ["postgres", "--fit-app"], ["postgres", "--fit-app", "--nextjs"],
    ["postgres", "--tanstack", "--fit-app"], ["plan-next-report", "--fit-app"],
    ["postgres", "--nextjs", "--fit-app", "--fit-app"], ["postgres", "--nextjs", "--fit-app", "--separate-state"],
    ["postgres", "--tanstack", "--nextjs"], ["postgres", "--nextjs", "--tanstack"],
    ["postgres", "work"], ["postgres", "work-closed-month"], ["work-closed-month"],
    ["postgres", "--report"], ["postgres", "--report", "--nextjs"], ["postgres", "--report", spec],
    ["postgres", "--report", "../bills.mts#buildReport"], ["postgres", "--report", "./bills.mts"],
    ["postgres", "--nextjs", "--report", "./bills.mts#buildReport"],
    ["postgres", "--report", "./bills.mts#buildReport", "--tanstack"],
    ["postgres", "--vscode"], ["postgres", "--separate-state"], ["postgres", "other-directory"],
    ["postgres", "--run-free-sample"], ["postgres", "--save-csv", "orders.csv"],
    ["--init", "--from", spec], ["--init", "--from", spec, "--separate-state"],
    ["--init", "--from", spec, "--name"], ["--init", "--from", spec, "--name", "../v2"],
    ["--init", "--from", spec, "--name", "v2", "--name", "v3"],
    ["--init", "--from", spec, "--separate-state", "--name", "v2"],
    ["--init", "--from", spec, "--name", "v2", "--separate-state", "--separate-state"],
    ["--init", "--from", spec, "--name", "v2", "--run-free-sample"],
    ["forecast", "--separate-state"], ["init"], ["init", "--run-free-sample"], ["init", "--from", spec],
    ["init", "--separate-state", spec], ["init", spec, "--run-free-sample"], ["init", spec, "--name"],
    ...["", "-v2", "../v2", "V2", "a".repeat(33)].map(label => ["init", spec, "--name", label]),
    ["init", spec, "--separate-state", "--name", "v2"], ["init", spec, "--name", "v2", "--name", "v3"],
    ["init", spec, "--name", "v2", "--run-free-sample"], ["init", spec, "--name", "--separate-state"],
    ["init", spec, "--separate-state", "--separate-state"],
    ["init", "./src/report.ts"], ["init", "./src/report.js#buildReport"], ["init", "/src/report.ts#buildReport"],
    ["try-app"], ["try-app", spec, "--timeout-ms", "120000"], ["try-app", spec, "--run-trusted", "--run-trusted"],
    ["try-app", spec, "--run-trusted", "--timeout-ms", "0"], ["try-app", spec, "--run-trusted", "--input-file", "a"],
    ["try-app", "../src/report.ts#buildReport", "--run-trusted"], ["try", spec, "--run-trusted"],
    ["try-app", spec, "--timing"], ["try-app", spec, "--timing", "--run-trusted"], ["try", spec, "--timing"],
    ["try-app", spec, "--run-trusted", "--timing", "--timing"],
    ["try-app", spec, "--run-trusted", "--timing", "--timeout-ms", "0"],
    ["try-app", spec, "--run-trusted", "--timing", "--input-file", "a"],
    ["--check-input", "sample.json"], ["--check-input", "--save", "sample.json"], ["--check-input", "--run-trusted"],
    ["--check-entry"], ["--check-entry", spec], ["check\n"], ["check", ""], ["check", "--help"],
    ["check", "--check-entry"], ["check", "--separate-state"], ["check", spec + "\n"], ["check", spec, spec],
    ["check", spec, "--json"], ["check", spec, ""], ["check", "./src/report.ts"], ["check", "./src/report.ts#"],
    ["check", "./src/report.mjs#buildReport"], ["check", "src/report.ts#buildReport"],
    ["check", "/src/report.ts#buildReport"],
    ["--vscode"], ["--vscode", "invoice"], ["invoice", "--vscode", "--vscode"], ["invoice", "--vscode", ""],
    ["invoice", "--vscode=true"], ["invoice", "--vscode\n"], ["forecast", "--vscode"],
    ["init", "--vscode"], ["init", spec, "--vscode"], ["check", "--vscode"], ["check", spec, "--vscode"],
    ["--demo"], ["DEMO"], ["demo\n"], ["demo", ""], ["demo", "demo"], ["demo", "demo-1"], ["demo", "--help"],
    ["demo", "--json"], ["demo", "--vscode"], ["demo", "sample.json"], ["invoice", "demo"],
  ]) {
    const result = run(cwd, args, extension);
    assert.equal(result.status, 2, JSON.stringify(args));
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /^Unsupported arguments\.\n\nUsage:/);
  }
  assert.deepEqual(readdirSync(cwd), []);
});

// Match the private one-row SQLite format used by hosted-trial-7958fa36.
function trialFixture(directory) {
  const file = join(directory, "trial.sqlite");
  const digest = value => hash("sha256", JSON.stringify(value));
  const plan = {
    owner: "uid-" + process.getuid(), id: "private-report",
    scope: {
      baseUrl: "https://primitivesystems.dev", environment: "development", backend: "aws",
      workspaceId: "ws_" + "1".repeat(32), projectId: "prj_" + "2".repeat(32), versionId: "ver_" + "3".repeat(32),
      digest: "a".repeat(64), name: "measure", timeoutSeconds: 120, maxAttempts: 1,
      reservedSeconds: 180, maxCreditMicroUsd: 18000,
    },
    key: "11111111-2222-4333-8444-555555555555", inputSha256: "b".repeat(64), resultSha256: "c".repeat(64),
    inputEnvelope: "items",
  };
  const prepared = { status: "prepared", plan, reviewSha256: digest(plan) };
  const runId = "run_" + "4".repeat(32);
  const createdAt = "2026-12-26T00:00:00Z";
  const accepted = { ...prepared, status: "accepted", runId, createdAt,
    binding: digest([prepared.reviewSha256, runId, createdAt]) };
  writeFileSync(file, "", { mode: 0o600 });
  const db = new DatabaseSync(file);
  try {
    db.exec("CREATE TABLE trial (slot INTEGER PRIMARY KEY CHECK(slot=1), body TEXT NOT NULL) STRICT");
    db.prepare("INSERT INTO trial VALUES (1, ?)").run(JSON.stringify(accepted));
  } finally { db.close(); }
  return { file, digest, plan, prepared, accepted, runId };
}

test("inspect-trial recovers only a bound local run ID, without an SDK or key", t => {
  const directory = temp(t);
  const { file, digest, plan, prepared, accepted, runId } = trialFixture(directory);
  const script = join(stubExtension(t), "gh-first-worker");
  function inspect(row, ...flags) {
    const db = new DatabaseSync(file);
    try { db.prepare("UPDATE trial SET body=?").run(JSON.stringify(row)); } finally { db.close(); }
    const before = readFileSync(file);
    // Grant only file reads. No vendor, child processes or file writes.
    const result = exec(process.execPath, [
      "--permission", "--allow-fs-read=" + script, "--allow-fs-read=" + directory, script, "inspect-trial", directory, ...flags,
    ], directory);
    assert.deepEqual(readFileSync(file), before);
    assert.deepEqual(readdirSync(directory), ["trial.sqlite"]);
    return result;
  }
  const unknown = { ...prepared, status: "unknown" };
  for (const row of [prepared, unknown, { ...unknown, reconcileId: runId }, accepted]) {
    const result = inspect(row);
    assert.equal(result.status, row === accepted ? 0 : 1, result.stderr);
    const checked = inspect(row, "--expect-review", prepared.reviewSha256);
    assert.equal(checked.status, result.status, checked.stderr);
    assert.equal(checked.stdout, result.stdout);
    assert.equal(checked.stderr, "");
    assert.equal(result.stderr, "");
    assert.deepEqual(JSON.parse(result.stdout), {
      mode: "local", recordedStatus: row.status, hostedResult: "unverified", ...(row === accepted ? { runId } : {}),
    });
  }
  // Another valid receipt for the same calculation, with a different approval.
  const secondPlan = { ...plan, key: "22222222-2222-4333-8444-555555555555" };
  const reviewSha256 = digest(secondPlan);
  const secondId = "run_" + "5".repeat(32);
  const second = { ...accepted, plan: secondPlan, reviewSha256, runId: secondId,
    binding: digest([reviewSha256, secondId, accepted.createdAt]) };
  const matched = inspect(second, "--expect-review", reviewSha256);
  assert.equal(JSON.parse(succeeded(matched)).runId, secondId);
  const wrong = inspect(second, "--expect-review", accepted.reviewSha256);
  assert.equal(wrong.status, 1);
  assert.equal(wrong.stdout, "");
  assert.match(wrong.stderr, /review does not match.*Do not submit again/);
  assert.doesNotMatch(wrong.stderr, /run_|[0-9a-f]{64}|private-report/);

  const damaged = inspect({ ...second, binding: accepted.binding }, "--expect-review", reviewSha256);
  assert.equal(damaged.status, 1);
  assert.equal(damaged.stdout, "");
  assert.match(damaged.stderr, /Could not inspect/);

  const other = { ...plan, owner: "uid-someone-else" };
  const invalid = { ...plan, scope: { ...plan.scope, maxAttempts: 2 } };
  for (const row of [
    { ...prepared, plan: other, reviewSha256: digest(other) },
    { ...prepared, plan: invalid, reviewSha256: digest(invalid) },
    { ...accepted, plan: { ...plan, id: "changed" } },
    { ...accepted, runId: "run_" + "5".repeat(32) }, { ...accepted, status: "unknown" },
    { ...accepted, createdAt: "2026-12-27T00:00:00Z" }, { ...accepted, status: "matched" },
    { ...accepted, reconcileId: runId }, { ...prepared, reconcileId: runId },
  ]) {
    const result = inspect(row);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.doesNotMatch(result.stderr, /private-report|11111111|run_|trial\.sqlite/);
  }
});

test("inspect-trial leaves missing, linked and non-private records alone", t => {
  const cwd = temp(t);
  const records = join(cwd, "private-records");
  const file = join(records, "trial.sqlite");
  function refused(dir) {
    const before = snapshot(cwd);
    const result = run(cwd, ["inspect-trial", dir]);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /Do not submit again/);
    assert.doesNotMatch(result.stderr, /private-records/);
    assert.deepEqual(snapshot(cwd), before);
  }
  refused(records);
  mkdirSync(records, { mode: 0o700 });
  refused(records);
  trialFixture(records);
  const inspect = () => succeeded(run(cwd, ["inspect-trial", "private-records"]));
  inspect();
  symlinkSync(records, join(cwd, "link"));
  refused("link/");
  const linked = join(cwd, "linked");
  mkdirSync(linked, { mode: 0o700 });
  symlinkSync(file, join(linked, "trial.sqlite"));
  refused(linked);
  linkSync(file, join(cwd, "copy"));
  refused(records);
  rmSync(join(cwd, "copy"));
  chmodSync(file, 0o644);
  refused(records);
  chmodSync(file, 0o600);
  chmodSync(records, 0o755);
  refused(records);
  chmodSync(records, 0o700);
  writeFileSync(file + "-journal", "");
  refused(records);
  rmSync(file + "-journal");
  inspect();
  const db = new DatabaseSync(file);
  try { db.exec("PRAGMA journal_mode=WAL"); } finally { db.close(); }
  assert.deepEqual(readdirSync(records), ["trial.sqlite"]);
  refused(records);
  writeFileSync(file, "invalid");
  refused(records);
});

test("passes only the allowed arguments, with cwd and an empty environment", (t) => {
  const extension = stubExtension(t, `console.log(JSON.stringify({
    args: process.argv.slice(2), cwd: process.cwd(), env: Object.keys(process.env),
  }));`);
  const cwd = temp(t);
  for (const [args, expected] of [
    [["invoice"], ["--init", "--example"]],
    [["forecast"], ["--init", "--forecast"]],
    [["csv"], ["--init"]],
    [["postgres"], ["--init", "--postgres"]],
    [["postgres", "--tanstack"], ["--init", "--postgres", "--tanstack"]],
    [["postgres", "--nextjs"], ["--init", "--postgres", "--nextjs"]],
    [["postgres", "--report", "./src/bills.mts#run"], ["--init", "--postgres", "--report", "./src/bills.mts#run"]],
    [["init", spec], ["--init", "--from", spec]],
    [["init", spec, "--name", "v2"], ["--init", "--from", spec, "--name", "v2"]],
    [["init", spec, "--name", "v2", "--separate-state"], ["--init", "--from", spec, "--name", "v2", "--separate-state"]],
    [["init", spec, "--separate-state"], ["--init", "--from", spec, "--separate-state"]],
    [["--init", "--from", spec, "--name", "v2"], ["--init", "--from", spec, "--name", "v2"]],
    [["--init", "--from", spec, "--name", "v2", "--separate-state"], ["--init", "--from", spec, "--name", "v2", "--separate-state"]],
    [["check"], ["--check-entry"]],
    [["check", spec], ["--check-entry", spec]],
    [["check", "./src/job.mts#report"], ["--check-entry", "./src/job.mts#report"]],
  ]) {
    const output = succeeded(run(cwd, args, extension));
    // Only --report adds the bills example after the vendored CLI's output.
    assert.equal(billsGuide.test(output), args[1] === "--report");
    const child = JSON.parse(args[1] === "--report" ? output.split("\n", 1)[0] : output);
    assert.deepEqual(child.args, expected);
    assert.equal(child.cwd, cwd);
    // macOS can add this one itself.
    assert.deepEqual(child.env.filter((name) => name !== "__CF_USER_TEXT_ENCODING"), []);
  }
});

test("reports setup and check failures", (t) => {
  const cwd = temp(t);
  const killed = 'process.kill(process.pid, "SIGKILL"); setInterval(() => {}, 1000);';
  for (const [source, status, message, command = "invoice"] of [
    [undefined, 1, /vendored worker is missing/],
    ['console.error("setup failed"); process.exitCode = 7;', 7, /setup failed/],
    [killed, 1, /Setup did not finish \(SIGKILL\)/],
    ['console.error("check failed"); process.exitCode = 7;', 7, /check failed/, "check"],
    [killed, 1, /The check did not finish \(SIGKILL\)/, "check"],
    [killed, 1, /The check did not finish \(SIGKILL\)/, "--check-input"],
  ]) {
    const result = run(cwd, [command], stubExtension(t, source));
    assert.equal(result.status, status);
    assert.match(result.stderr, message);
  }
});

test("runs as an executable from paths with spaces, under a parent ESM package", (t) => {
  const parent = temp(t);
  writeFileSync(join(parent, "package.json"), '{"type":"module"}\n');
  const extension = join(parent, "my extensions", "gh-first-worker");
  mkdirSync(extension, { recursive: true });
  cpSync(join(root, "gh-first-worker"), join(extension, "gh-first-worker"));
  cpSync(join(root, "vendor"), join(extension, "vendor"), { recursive: true });
  const app = join(parent, "my app");
  mkdirSync(app);
  addReport(app, "export function buildReport() { return 1; }\n");
  for (const args of [["invoice"], ["forecast"], ["init", spec]]) {
    succeeded(exec(join(extension, "gh-first-worker"), args, app));
  }
  assert.deepEqual(readdirSync(app).sort(),
    ["first-job", "forecast-worker", "invoice-worker", "package.json", "src"]);
  for (const file of [
    "first-job/worker.mjs", "forecast-worker/forecast.ts", "forecast-worker/first-job/worker.mjs",
    "invoice-worker/report.mts", "invoice-worker/first-job/worker.mjs",
  ]) assert.ok(existsSync(join(app, file)), file);
  assert.deepEqual(readdirSync(extension).sort(), ["gh-first-worker", "vendor"]);
});

test("never overwrites an existing directory", (t) => {
  const app = temp(t);
  addReport(app, "export function buildReport() { return 1; }\n");
  for (const [args, directory] of [
    [["invoice"], "invoice-worker"], [["forecast"], "forecast-worker"], [["postgres"], "postgres-worker"],
    [["postgres", "--tanstack"], "postgres-worker"], [["postgres", "--nextjs"], "postgres-worker"],
    [["csv"], "first-export"],
    [["init", spec], "first-job"], [["init", spec, "--separate-state"], "first-job"],
    [["init", spec, "--name", "v2"], "first-job-v2"],
    [["--init", "--from", spec, "--name", "v2"], "first-job-v2"],
    [["--init", "--from", spec, "--name", "v2", "--separate-state"], "first-job-v2"],
    [["init", spec, "--name", "v2", "--separate-state"], "first-job-v2"],
  ]) {
    const target = join(app, directory);
    mkdirSync(target, { recursive: true });
    writeFileSync(join(target, "keep.txt"), "original\n");
    const result = run(app, args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /already exists/);
    assert.deepEqual(readdirSync(target), ["keep.txt"]);
    assert.equal(readFileSync(join(target, "keep.txt"), "utf8"), "original\n");
  }
});

test("csv refuses to start a second queue after a lost reply", t => {
  const app = temp(t);
  succeeded(run(app, ["csv"]));
  const csv = join(app, "first-export");
  const worker = (...args) => JSON.parse(succeeded(exec(process.execPath, ["worker.mjs", ...args], csv)));
  const pending = worker("request", "november", "2026-11");
  for (const cwd of [app, csv]) {
    const retry = run(cwd, ["csv"]);
    assert.equal(retry.status, 1);
    assert.equal(retry.stdout, "");
    assert.match(retry.stderr, /separate queue.*do not resubmit.*node worker\.mjs status ID/);
    assert.equal(existsSync(join(csv, "first-export")), false);
    assert.deepEqual(worker("status", "november"), pending);
  }
});

test("csv leaves an incomplete restore alone", t => {
  const app = temp(t);
  writeFileSync(join(app, "first-export.sqlite-wal"), "keep");
  const result = run(app, ["csv"]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Stop.*matching database.*before opening/);
  assert.doesNotMatch(result.stderr, /node worker/);
  assert.deepEqual(readdirSync(app), ["first-export.sqlite-wal"]);
  assert.equal(readFileSync(join(app, "first-export.sqlite-wal"), "utf8"), "keep");
});

test("check-csv reads only the requested row without loading starter code or changing files", t => {
  const cwd = temp(t);
  const file = join(cwd, "first-export.sqlite");
  const check = (id, month = "2026-11") => run(cwd, ["check-csv", id, month]);
  assert.equal(check("november").status, 1);
  assert.deepEqual(readdirSync(cwd), []);

  for (const name of ["worker.mjs", "check-csv.mjs", "save-csv.mjs"]) {
    writeFileSync(join(cwd, name), 'throw Error("Local code ran");');
  }
  const csv = "item,count\r\ncafé,7\r\n";
  writeFileSync(join(cwd, "november.csv"), "separate copy");
  const db = new DatabaseSync(file);
  try {
    db.exec(`CREATE TABLE exports (id TEXT PRIMARY KEY, month TEXT NOT NULL,
      rows INTEGER, bytes INTEGER, sha256 TEXT, csv TEXT)`);
    const insert = db.prepare("INSERT INTO exports VALUES (?, '2026-11', ?, ?, ?, ?)");
    insert.run("waiting", null, null, null, null);
    insert.run("november", 1, Buffer.byteLength(csv), hash("sha256", csv), csv);
    insert.run("partial", 1, Buffer.byteLength(csv), null, csv);
    insert.run("changed", 1, Buffer.byteLength(csv), "0".repeat(64), csv);
  } finally { db.close(); }

  const before = readFileSync(file);
  const files = readdirSync(cwd);
  assert.equal(succeeded(check("waiting")), '{"status":"pending"}\n');
  assert.equal(succeeded(check("november")), '{"status":"succeeded"}\n');
  for (const [id, month, message] of [
    ["November", "2026-11", /Expected one request/],
    ["november", "2026-12", /month does not match/],
    ["partial", "2026-11", /inconsistent CSV/],
    ["changed", "2026-11", /inconsistent CSV/],
  ]) {
    const result = check(id, month);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, message);
    assert.doesNotMatch(result.stderr, /café|Local code ran/);
  }
  assert.deepEqual(readdirSync(cwd), files);
  assert.deepEqual(readFileSync(file), before);
  assert.equal(readFileSync(join(cwd, "november.csv"), "utf8"), "separate copy");
});

test("csv checks the original month before finishing or replaying a named request", t => {
  const app = temp(t);
  const guide = succeeded(run(app, ["csv"]));
  assert.ok(guide.includes("node worker.mjs work-checked november 2026-11"));
  const cwd = join(app, "first-export");
  const call = (...args) => exec(process.execPath, ["worker.mjs", ...args], cwd);
  const worker = (...args) => JSON.parse(succeeded(call(...args)));
  const older = worker("request", "october", "2026-10");
  worker("request", "november", "2026-11");
  const queue = join(cwd, "first-export.sqlite");
  for (const status of ["pending", "succeeded"]) {
    const before = readFileSync(queue);
    const wrong = call("work-checked", "november", "2026-12");
    assert.equal(wrong.status, 1);
    assert.equal(wrong.stdout, "");
    assert.ok(readFileSync(queue).equals(before));
    assert.equal(worker("status", "november").status, status);
    const receipt = worker("work-checked", "november", "2026-11");
    assert.equal(receipt.status, "succeeded");
    assert.equal(receipt.month, "2026-11");
    assert.deepEqual(worker("status", "november"), receipt);
  }
  assert.deepEqual(worker("status", "october"), older);
});

test("csv recovers the original export without picking up another job or replacing a file", (t) => {
  const cwd = temp(t);
  const output = succeeded(run(cwd, ["csv"]));
  const project = join(cwd, "first-export");
  assert.deepEqual(readdirSync(cwd), ["first-export"]);
  assert.equal(lstatSync(project).mode & 0o777, 0o700);
  assert.equal(existsSync(join(project, "first-export.sqlite")), false);
  assert.ok(output.includes("node save-csv.mjs november 2026-11 november.csv"));

  const node = (...args) => exec(process.execPath, args, project);
  const worker = (...args) => JSON.parse(succeeded(node("worker.mjs", ...args)));
  const save = (...flags) => node("save-csv.mjs", ...flags, "november", "2026-11", "november.csv");
  worker("request", "november", "2026-11");
  const pending = worker("request", "december", "2026-12");
  assert.equal(pending.status, "pending");
  // Discard both replies. A second work-next would pick up December.
  succeeded(node("worker.mjs", "work-next"));
  succeeded(save());

  const receipt = worker("status", "november");
  assert.equal(receipt.status, "succeeded");
  const file = join(project, "november.csv");
  const bytes = readFileSync(file);
  assert.equal(hash("sha256", bytes), receipt.sha256);
  assert.deepEqual(JSON.parse(succeeded(save("--check"))), { ...receipt, status: "verified", file: "november.csv" });
  bytes[0] ^= 1;
  writeFileSync(file, bytes);
  assert.equal(save("--check").status, 1);
  assert.equal(save().status, 1);
  assert.deepEqual(readFileSync(file), bytes);
  assert.deepEqual(worker("status", "december"), pending);
});

test("postgres writes private files and the printed route check needs no install", (t) => {
  const cwd = temp(t);
  const output = succeeded(run(cwd, ["postgres"]));
  const project = join(cwd, "postgres-worker");
  assert.deepEqual(readdirSync(cwd), ["postgres-worker"]);
  assert.deepEqual(readdirSync(project).sort(), ["LICENSE", "check-job-input.mjs", "package.json", "server"]);
  assert.equal(lstatSync(project).mode & 0o777, 0o700);
  const manifest = JSON.parse(readFileSync(join(project, "package.json"), "utf8"));
  assert.equal(manifest.private, true);
  assert.deepEqual(manifest.dependencies, { pg: "8.23.1" });
  const server = join(project, "server");
  const templates = join(root, "vendor/first-worker/examples/postgres-worker");
  const service = join(templates, "../postgres-service");
  const files = [...readdirSync(templates), "service.mjs", "SERVICE.md"];
  assert.deepEqual(readdirSync(server).sort(), files.sort());
  for (const name of files) {
    const folder = name === "service.mjs" || name === "SERVICE.md" ? service : templates;
    assert.deepEqual(readFileSync(join(server, name)), readFileSync(join(folder, name)));
  }
  const check = "postgres-worker/server/route.test.mjs";
  assert.ok(output.includes("node --test " + check));
  assert.ok(output.includes("postgres-worker/server/README.md"));
  assert.ok(output.includes("For fixed orders, try work-closed-month after confirming the saved request."));
  succeeded(exec(process.execPath, ["--test", check], cwd));
});

test("postgres --report copies one query without importing it or touching the app", (t) => {
  const app = temp(t);
  const code = [
    'import { writeFileSync } from "node:fs";',
    'writeFileSync("loaded", "reviewed");',
    'export function buildReport(db: unknown) { throw Error("do not calculate"); }',
  ].join("\n");
  const source = join(app, "bills.mts");
  writeFileSync(source, code);
  const args = ["postgres", "--report", "./bills.mts#buildReport"];
  const output = succeeded(run(app, args));
  assert.deepEqual(readdirSync(app).sort(), ["bills.mts", "postgres-worker"]);
  assert.equal(readFileSync(source, "utf8"), code);
  const project = join(app, "postgres-worker");
  const server = join(project, "server");
  assert.deepEqual(readdirSync(project).sort(), ["LICENSE", "README.md", "check-job-input.mjs", "package.json", "server"]);
  assert.deepEqual(readdirSync(server).sort(), [
    "demo.mjs", "job.json", "pool.mjs", "query.mts", "queue.d.mts", "queue.mjs",
    "read.mjs", "report.mjs", "schema.sql", "service.mjs",
  ]);
  const query = join(server, "query.mts");
  assert.equal(lstatSync(query).mode & 0o777, 0o600);
  assert.equal(readFileSync(query, "utf8"), code);
  const job = JSON.parse(readFileSync(join(server, "job.json"), "utf8"));
  assert.equal(job.exportName, "buildReport");
  assert.equal(job.sha256, hash("sha256", code));
  assert.match(job.schema, /^primitive_app_[a-f0-9]{32}$/);
  for (const file of ["schema.sql", "queue.mjs"]) {
    const text = readFileSync(join(server, file), "utf8");
    assert.ok(text.includes(job.schema + ".jobs"));
    assert.doesNotMatch(text, /primitive_reports/);
  }
  assert.ok(output.includes("postgres-worker/README.md"));
  assert.ok(output.includes("confirm"));
  assert.match(output, billsGuide);
  assert.ok(output.includes("checkBills(id)"));
  writeFileSync(source, 'throw Error("changed original");');
  const before = snapshot(app);
  const retry = run(app, args);
  assert.equal(retry.status, 1);
  assert.doesNotMatch(retry.stdout, billsGuide);
  assert.deepEqual(snapshot(app), before);
  const load = ["postgres-worker/server/report.mjs"];
  assert.deepEqual(JSON.parse(succeeded(exec(process.execPath, load, app))), { status: "loaded", schema: job.schema });
  assert.equal(readFileSync(join(app, "loaded"), "utf8"), "reviewed");
});

test("postgres --report refuses a different query's queue before loading code or opening the pool", (t) => {
  function generate(name) {
    const app = temp(t);
    writeFileSync(join(app, "bills.mts"), [
      'import { writeFileSync } from "node:fs";',
      'writeFileSync("loaded", "yes");',
      'export function overdue() {}',
      'export function dueToday() {}',
    ].join("\n"));
    succeeded(run(app, ["postgres", "--report", "./bills.mts#" + name]));
    return join(app, "postgres-worker/server");
  }
  const original = generate("overdue");
  const revised = generate("dueToday");
  const queue = join(revised, "queue.mjs");
  const matching = readFileSync(queue);
  writeFileSync(join(revised, "pool.mjs"), 'import { writeFileSync } from "node:fs"; writeFileSync("opened", "yes");');
  cpSync(join(original, "queue.mjs"), queue);
  const before = snapshot(revised);
  const check = (...args) => exec(process.execPath, args, revised);
  assert.equal(check("report.mjs").status, 1);
  assert.equal(check("service.mjs", "--once").status, 1);
  assert.equal(check("demo.mjs", "status", "due-1", "alice").status, 2);
  assert.deepEqual(snapshot(revised), before);
  writeFileSync(queue, matching);
  assert.equal(JSON.parse(succeeded(check("report.mjs"))).status, "loaded");
  assert.equal(readFileSync(join(revised, "loaded"), "utf8"), "yes");
});

test("postgres --report stops on missing, oversized or linked modules before setup", (t) => {
  const app = temp(t);
  const args = ["postgres", "--report", "./bills.mts#buildReport"];
  const source = join(app, "bills.mts");
  function rejected() {
    const before = snapshot(app);
    assert.equal(run(app, args).status, 1);
    assert.deepEqual(snapshot(app), before);
  }
  rejected();
  writeFileSync(source, "x".repeat(262145));
  rejected();
  rmSync(source);
  writeFileSync(join(app, "other.mts"), "export function buildReport() {}");
  symlinkSync("other.mts", source);
  rejected();
});

test("postgres adds only the selected framework templates and leaves the app alone", (t) => {
  for (const [framework, route, access] of [
    ["tanstack", "tanstack-postgres/reports.$.ts", "src/lib/report-access.server.ts"],
    ["nextjs", "next-postgres/route.ts", "lib/report-access.ts"],
  ]) {
    const app = temp(t);
    mkdirSync(join(app, dirname(access)), { recursive: true });
    writeFileSync(join(app, access), "existing access checks");
    const before = snapshot(app);
    const output = succeeded(run(app, ["postgres", "--" + framework]));
    const project = join(app, "postgres-worker");
    const folder = join(project, framework);
    assert.deepEqual(readdirSync(project).sort(), ["LICENSE", "check-job-input.mjs", framework, "package.json", "server"].sort());
    assert.equal(lstatSync(folder).mode & 0o777, 0o700);
    const files = { "route.ts": route, "client.ts": "next-postgres/client.ts" };
    if (framework === "nextjs") files["NovemberReport.tsx"] = "next-postgres/NovemberReport.tsx";
    assert.deepEqual(readdirSync(folder).sort(), Object.keys(files).sort().map(name => name + ".template"));
    for (const [name, source] of Object.entries(files)) {
      const file = join(folder, name + ".template");
      assert.equal(lstatSync(file).mode & 0o777, 0o600);
      assert.deepEqual(readFileSync(file), readFileSync(join(root, "vendor/first-worker/examples", source)));
      assert.ok(output.includes("postgres-worker/" + framework + "/" + name + ".template"));
    }
    // The shared client narrows JSON to Record<string, unknown>. Dot access
    // on those fields fails TS4111 with noPropertyAccessFromIndexSignature.
    const client = readFileSync(join(folder, "client.ts.template"), "utf8");
    assert.doesNotMatch(client, /\b(?:value\.month|reply\.(?:status|result|error))\b/);
    assert.ok(output.includes(access));
    assert.match(output, /demo-orders\.sql\. Stop there\.\s+Submit only from the app\./);
    assert.doesNotMatch(output, /demo\.mjs (submit|confirm|status)|work-closed-month/);
    if (framework === "nextjs") {
      assert.ok(output.includes("app/api/reports/[[...path]]/route.ts"));
      assert.ok(output.includes('orderReport("next-november", "2026-11").confirm()'));
      assert.ok(output.includes("next-postgres/README.md#add-one-app-router-route"));
    } else {
      assert.ok(output.includes("src/routes/api.reports.$.ts"));
      assert.ok(output.includes("Check to confirm the original ID and month"));
      assert.ok(output.includes("tanstack-postgres/README.md#add-one-server-route"));
    }
    rmSync(project, { recursive: true });
    assert.deepEqual(snapshot(app), before);
  }
});

test("plan-next-report checks a new route without loading the app or creating a worker", (t) => {
  const app = temp(t);
  const plan = () => {
    const before = snapshot(app);
    const result = run(app, ["plan-next-report"]);
    assert.deepEqual(snapshot(app), before);
    return result;
  };
  writeFileSync(join(app, "package.json"), '{"private":true}');
  const trap = "throw new Error('loaded app code');";
  writeFileSync(join(app, "next.config.mjs"), trap);
  mkdirSync(join(app, "src/app"), { recursive: true });
  const free = succeeded(plan());
  assert.match(free, /^PLAN_REPORTS\n/);
  assert.ok(free.includes("src/app/reports/[[...path]]/route.ts"));

  mkdirSync(join(app, "src/app/reports"));
  writeFileSync(join(app, "src/app/reports/page.tsx"), trap);
  const page = succeeded(plan());
  assert.match(page, /^PLAN_API_REPORTS\n/);
  assert.ok(page.includes("src/app/api/reports/[[...path]]/route.ts"));
  assert.ok(page.includes('from "../../../../../postgres-worker/server/route.mjs"'));
  assert.ok(page.includes("handleReportRequest(request, owner, pool, reportPath)"));

  mkdirSync(join(app, "app"));
  const refused = plan();
  assert.equal(refused.status, 2);
  assert.equal(refused.stdout, "");
  assert.match(refused.stderr, /^REFUSED_APP_AMBIGUOUS\n/);
});

test("plan-next-report --json reports only the current package and never authorizes setup", (t) => {
  const app = temp(t);
  const command = ["plan-next-report", "--json"];
  const inspect = (status) => {
    const before = snapshot(app);
    const result = run(app, command, root, "ignored stdin");
    assert.deepEqual(snapshot(app), before);
    assert.equal(result.status, status, result.stderr);
    assert.equal(result.stderr, "");
    assert.doesNotMatch(result.stdout, /private-tenant|synthetic/);
    const record = JSON.parse(result.stdout);
    assert.equal(record.schemaVersion, 1);
    assert.equal(record.ok, status === 0);
    assert.equal(record.stop, true);
    assert.equal(record.setupAuthorized, false);
    assert.match(record.recovery, /do not submit again/i);
    return record;
  };

  writeFileSync(join(app, "package.json"), "{}");
  mkdirSync(join(app, "src/app/private-tenant"), { recursive: true });
  writeFileSync(join(app, "next.config.mjs"), "throw Error('loaded app code')");
  const fresh = inspect(0);
  assert.equal(fresh.code, "PLAN_REPORTS");
  assert.equal(fresh.layout, "src/app");
  assert.equal(fresh.workerStatus, "missing");
  assert.equal(fresh.nextStep, "REVIEW_BEFORE_SETUP");

  mkdirSync(join(app, "src/app/reports"));
  writeFileSync(join(app, "src/app/reports/page.tsx"), "throw Error('loaded page')");
  mkdirSync(join(app, "postgres-worker/server"), { recursive: true });
  writeFileSync(join(app, "postgres-worker/server/route.mjs"), "throw Error('loaded worker')");
  writeFileSync(join(app, "postgres-worker/check-job-input.mjs"), "");
  const page = inspect(0);
  assert.equal(page.code, "PLAN_API_REPORTS");
  assert.equal(page.reportPath, "/api/reports");
  assert.equal(page.workerStatus, "existing");
  assert.equal(page.nextStep, "REVIEW_EXISTING_WORKER");

  mkdirSync(join(app, "app"));
  const refused = inspect(2);
  assert.equal(refused.code, "REFUSED_APP_AMBIGUOUS");
  assert.equal(refused.layout, null);
  assert.equal(refused.workerStatus, "unknown");
  assert.equal(refused.nextStep, "REVIEW_BY_HAND");
  assert.equal("route" in refused, false);
});

const fitArgs = ["postgres", "--nextjs", "--fit-app"];

test("postgres --nextjs --fit-app fits only new inactive files and keeps the original page", (t) => {
  for (const [app, page] of [
    ["app", null], ["src/app", "reports"], ["app", "(team)/reports"], ["src/app", "(team)/reports"],
  ]) {
    const cwd = temp(t);
    const moved = page !== null;
    const mount = moved ? "/api/reports" : "/reports";
    mkdirSync(join(cwd, app), { recursive: true });
    writeFileSync(join(cwd, "package.json"), "{}");
    writeFileSync(join(cwd, "next.config.mjs"), "throw Error('app code ran')");
    if (moved) {
      mkdirSync(join(cwd, app, page), { recursive: true });
      writeFileSync(join(cwd, app, page, "page.tsx"), "existing page");
    }
    if (page === "(team)/reports") {
      mkdirSync(join(cwd, app, "(team)/feed.xml"));
      writeFileSync(join(cwd, app, "(team)/feed.xml/route.ts"), "throw Error('feed code ran')");
    }
    const route = app + mount + "/[[...path]]/route.ts";
    const lib = app === "src/app" ? "src/lib/" : "lib/";
    const review = (status, step) => {
      const plan = JSON.parse(succeeded(run(cwd, ["plan-next-report", "--json"])));
      assert.equal(plan.route, route);
      assert.equal(plan.reportPath, mount);
      assert.equal(plan.client, lib + "order-report.ts");
      assert.equal(plan.workerStatus, status);
      assert.equal(plan.nextStep, step);
      assert.equal(plan.stop, true);
      assert.equal(plan.setupAuthorized, false);
    };
    const before = snapshot(cwd);
    assert.ok(succeeded(run(cwd, ["plan-next-report"])).includes(route));
    review("missing", "REVIEW_BEFORE_SETUP");
    assert.deepEqual(snapshot(cwd), before);
    const output = succeeded(run(cwd, fitArgs));
    for (const text of [route, app + "/NovemberReport.tsx", lib + "order-report.ts", lib + "report-access.ts",
      "https://github.com/primitivesystemsdev/examples/blob/622cf6ce66734eadaa80f57eabc036e1dc14bde5/examples/next-postgres/README.md#connect-report-access",
      "No app route was added", "original ID and month", "basePath", "reportOrigin", "authorizedReportOwner"]) {
      assert.ok(output.includes(text), text);
    }
    assert.doesNotMatch(output, /work-closed-month|demo\.mjs submit|Reserve \/reports/);
    const worker = join(cwd, "postgres-worker");
    const dest = join(worker, "nextjs");
    assert.equal(lstatSync(dest).mode & 0o777, 0o700);
    assert.deepEqual(readdirSync(dest).sort(), ["NovemberReport.tsx.template", "client.ts.template", "route.ts.template"]);
    const template = name => readFileSync(join(dest, name + ".template"), "utf8");
    for (const name of readdirSync(dest)) assert.equal(lstatSync(join(dest, name)).mode & 0o777, 0o600);
    const match = template("route.ts").match(/import \{ handleReportRequest \} from "([^"]+)"/);
    assert.equal(resolve(cwd, dirname(route), match[1]), join(worker, "server/route.mjs"));
    assert.ok(template("client.ts").includes(` = "${mount}";`));
    assert.equal(template("route.ts").includes("handleReportRequest(request, owner, pool, reportPath)"), moved);
    const saved = snapshot(cwd);
    review("existing", "REVIEW_EXISTING_WORKER");
    const retry = run(cwd, fitArgs);
    assert.equal(retry.status, 2);
    assert.match(retry.stderr, /^REFUSED_WORKER_EXISTS\n/);
    assert.equal(retry.stdout, "");
    assert.deepEqual(snapshot(cwd), saved);
    rmSync(worker, { recursive: true });
    assert.deepEqual(snapshot(cwd), before);
  }
});

test("plan-next-report and fitted setup refuse ambiguous grouped pages without writing", (t) => {
  for (const conflict of ["reports/page.tsx", "(other)/reports/page.tsx", "(team)/reports/route.ts",
    "(team)/api.json/route.ts", "(team)/reports.xml/route.ts", "(team)/[slug]/page.tsx"]) {
    const cwd = temp(t);
    writeFileSync(join(cwd, "package.json"), "{}");
    for (const path of ["(team)/reports/page.tsx", "(team)/feed.xml/route.ts", conflict]) {
      mkdirSync(join(cwd, "app", dirname(path)), { recursive: true });
      writeFileSync(join(cwd, "app", path), "throw Error('app code ran')");
    }
    const before = snapshot(cwd);
    const result = run(cwd, ["plan-next-report", "--json"]);
    assert.equal(result.status, 2, conflict);
    const plan = JSON.parse(result.stdout);
    assert.equal(plan.code, "REFUSED_UNCERTAIN_ROUTE");
    assert.equal(plan.setupAuthorized, false);
    assert.equal("route" in plan, false);
    const fit = run(cwd, fitArgs);
    assert.equal(fit.status, 2, conflict);
    assert.equal(fit.stdout, "");
    assert.match(fit.stderr, /^REFUSED_UNCERTAIN_ROUTE\n/);
    assert.deepEqual(snapshot(cwd), before);
  }
});

test("fitted setup stops before installation on a route conflict or worker link", (t) => {
  const cwd = temp(t);
  writeFileSync(join(cwd, "package.json"), "{}");
  mkdirSync(join(cwd, "app/api/reports"), { recursive: true });
  const refuse = code => {
    const before = snapshot(cwd);
    const result = run(cwd, fitArgs);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr.split("\n")[0], code);
    assert.deepEqual(snapshot(cwd), before);
  };
  refuse("REFUSED_OCCUPIED");
  rmSync(join(cwd, "app/api"), { recursive: true });
  const other = temp(t);
  symlinkSync(other, join(cwd, "postgres-worker"), "dir");
  refuse("REFUSED_LINK");
  assert.deepEqual(readdirSync(other), []);
});

test("fitted setup reports an incomplete install and never follows a substituted destination", (t) => {
  const cwd = temp(t);
  const other = temp(t);
  mkdirSync(join(cwd, "app"));
  writeFileSync(join(cwd, "package.json"), "{}");
  const extension = temp(t);
  cpSync(join(root, "gh-first-worker"), join(extension, "gh-first-worker"));
  cpSync(join(root, "vendor/first-worker"), join(extension, "vendor/first-worker"), { recursive: true });
  writeFileSync(join(extension, vendorEntry), `
    import { symlinkSync } from "node:fs";
    import assert from "node:assert/strict";
    assert.deepEqual(process.argv.slice(2), ["--init", "--postgres"]);
    assert.equal(process.env.GH_TOKEN, undefined);
    symlinkSync(${JSON.stringify(other)}, "postgres-worker", "dir");
  `);
  const result = run(cwd, fitArgs, extension);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /inactive templates are incomplete/);
  assert.ok(lstatSync(join(cwd, "postgres-worker")).isSymbolicLink());
  assert.deepEqual(readdirSync(other), []);
});

test("Next.js setup keeps a src/app dashboard and points both routes at the same worker", (t) => {
  const app = temp(t);
  const dashboard = join(app, "src/app/reports");
  mkdirSync(dashboard, { recursive: true });
  writeFileSync(join(dashboard, "page.tsx"), "existing page");
  const before = snapshot(app);
  const args = ["postgres", "--nextjs"];
  const output = succeeded(run(app, args));
  assert.ok(output.includes("Stop if both app/ and src/app/ exist"));
  assert.ok(output.includes("app/ and lib/ files below under src/"));
  assert.ok(output.includes("https://github.com/primitivesystemsdev/examples/blob/820d57e6342726bfbb3ffa1d43e3a173ff75825b/examples/next-postgres/README.md#add-one-app-router-route"));
  assert.doesNotMatch(output, /a root app\//);
  const lines = output.split("\n");
  for (const mount of ["reports", "api/reports"]) {
    const route = "src/app/" + mount + "/[[...path]]/route.ts";
    const line = lines.findIndex(item => item.trim() === route);
    assert.ok(line >= 0, route);
    const specifier = lines[line + 1].trim();
    assert.equal(resolve(app, dirname(route), specifier), join(app, "postgres-worker/server/route.mjs"));
  }
  const saved = snapshot(app);
  const retry = run(app, args);
  assert.equal(retry.status, 1);
  assert.doesNotMatch(retry.stdout, /src\/app\//);
  assert.deepEqual(snapshot(app), saved);
  rmSync(join(app, "postgres-worker"), { recursive: true });
  assert.deepEqual(snapshot(app), before);
});

test("the shared client accepts only the exact receipt path or its same-origin URL", async (t) => {
  const { orderReport } = await import("./vendor/first-worker/examples/next-postgres/client.ts");
  const origin = "https://app.example";
  const path = "/reports/november";
  let receipt = origin + path;
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ status: "pending" }, { status: 202, headers: { location: receipt } }));
  const report = orderReport("november", "2026-11");
  assert.equal((await report.confirm()).status, "unknown");
  Object.defineProperty(globalThis, "location", { configurable: true, value: { origin } });
  t.after(() => { delete globalThis.location; });
  for (const [location, expected] of [
    [path, "pending"], [origin + path, "pending"], ["https://other.example" + path, "unknown"],
    [origin + path + "-old", "unknown"], [origin + path + "?retry", "unknown"],
  ]) {
    receipt = location;
    assert.equal((await report.confirm()).status, expected, location);
  }
  assert.equal(fetch.mock.calls.length, 6);
  for (const { arguments: [url, options] } of fetch.mock.calls) {
    assert.equal(url, "/reports/requests/confirm");
    assert.equal(options.redirect, "error");
  }
});

test("both clients confirm a lost save on /api/reports without a second insert", async (t) => {
  for (const framework of ["nextjs", "tanstack"]) {
    const app = temp(t);
    const output = succeeded(run(app, ["postgres", "--" + framework]));
    assert.ok(output.includes("/api/reports") && output.includes("postgres-worker/server/route.md"));
    const worker = join(app, "postgres-worker");
    const template = readFileSync(join(worker, framework, "client.ts.template"), "utf8");
    const client = join(app, "order-report.ts");
    writeFileSync(client, template.replace(' = "/reports";', ' = "/api/reports";'));
    const { orderReport, reportPath } = await import(pathToFileURL(client).href);
    const { handleReportRequest } = await import(pathToFileURL(join(worker, "server/route.mjs")).href);
    assert.equal(reportPath, "/api/reports");

    const calls = [];
    const pool = { async query(sql) {
      calls.push(sql.split(" ")[0]);
      return { rows: [{ input: '{"month":"2026-11"}', status: "pending" }] };
    } };
    const fetch = t.mock.method(globalThis, "fetch", async (path, init) => {
      const request = new Request("https://app.example" + path, init);
      const reply = await handleReportRequest(request, "demo-alice", pool, reportPath);
      if (path === reportPath) throw new Error("lost reply");
      return reply;
    });
    const report = orderReport("november", "2026-11");
    assert.equal((await report.saveOnce()).status, "unknown");
    assert.equal((await orderReport("november", "2026-11").confirm()).status, "pending");
    assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0]), ["/api/reports", "/api/reports/requests/confirm"]);
    assert.deepEqual(calls, ["INSERT", "SELECT"]);
    fetch.mock.restore();
  }
});

test("generated PostgreSQL reports agree across a page boundary for fixed orders", async (t) => {
  const cwd = temp(t);
  succeeded(run(cwd, ["postgres"]));
  const report = join(cwd, "postgres-worker/server/report.mts");
  const { buildReport, buildClosedMonth } = await import(pathToFileURL(report).href);
  const orders = Array.from({ length: 1001 }, (_, index) => ({
    order_id: String(1000 + index), total_cents: 100, refunded_cents: 0, charge_cents: [100],
  }));
  orders[999].charge_cents = [100, 100];
  orders[1000].charge_cents = [75];
  const key = { owner: "demo-alice", id: "november", signal: new AbortController().signal };
  const input = { month: "2026-11" };
  const reads = [];
  const pool = {
    async query(_sql, params) {
      reads.push(params);
      if (params.length === 2) return { rows: orders };
      const [, , after, limit] = params;
      return { rows: orders.filter(row => after === null || row.order_id > after).slice(0, limit) };
    },
  };
  const live = await buildReport(pool, input, key);
  const closed = await buildClosedMonth(pool, input, key);
  assert.deepEqual(reads, [
    ["demo-alice", "2026-11-01"],
    ["demo-alice", "2026-11-01", null, 1000],
    ["demo-alice", "2026-11-01", "1999", 1000],
  ]);
  assert.deepEqual(closed, live);
  assert.equal(closed.ordersChecked, 1001);
  assert.equal(closed.overpaidCents, 100);
  assert.equal(closed.underpaidCents, 25);
});

test("generated PostgreSQL reports balance split payments and reject bigint[] strings", async (t) => {
  const cwd = temp(t);
  succeeded(run(cwd, ["postgres"]));
  const report = join(cwd, "postgres-worker/server/report.mts");
  const { buildReport, buildClosedMonth } = await import(pathToFileURL(report).href);
  const input = { month: "2026-11" };
  const key = { owner: "demo-alice", id: "november", signal: new AbortController().signal };
  const order = { order_id: "split", total_cents: 6000, refunded_cents: 0 };
  const pool = charge_cents => ({ query: async () => ({ rows: [{ ...order, charge_cents }] }) });
  for (const build of [buildReport, buildClosedMonth]) {
    assert.deepEqual(await build(pool([3000, 3000]), input, key), {
      ...input, ordersChecked: 1, overpaidCents: 0, underpaidCents: 0, exceptions: [],
    });
    // The default pg parser returns strings for bigint[].
    await assert.rejects(build(pool(["3000", "3000"]), input, key), /whole, non-negative cents/);
  }
});

test("a fresh process picks up a saved invoice", (t) => {
  const cwd = temp(t);
  succeeded(run(cwd, ["invoice"]));
  // Setup alone creates no queue.
  assert.deepEqual(readdirSync(cwd, { recursive: true }).filter((name) => name.includes(".sqlite")), []);
  const app = join(cwd, "invoice-worker");
  const sample = readFileSync(join(app, "sample.json"));
  // Each action is a separate Node process.
  const worker = (action) =>
    succeeded(exec(process.execPath, ["first-job/worker.mjs", action, "demo-1"], app, sample));
  worker("request");
  assert.match(worker("confirm"), /"pending"/);
  worker("work-checked");
  assert.match(worker("confirm"), /"succeeded"/);
  const output = exec(process.execPath, ["first-job/save-text.mjs", "demo-1", "sample.json", "invoice.csv"], app);
  assert.equal(output.status, 1);
  assert.equal(existsSync(join(app, "invoice.csv")), false);
  const answer = worker("result-checked");
  assert.match(answer, /"count":\s*3\b/);
  assert.match(answer, /"total":\s*250\b/);
});

test("invoice --vscode adds only the bundled tasks, under CJS and ESM parents", (t) => {
  const plain = temp(t);
  succeeded(run(plain, ["invoice"]));
  const plainFiles = readdirSync(join(plain, "invoice-worker"), { recursive: true });
  assert.ok(!plainFiles.includes(".vscode"));
  const guide = readFileSync(join(plain, "invoice-worker/first-job/README.md"), "utf8");
  assert.match(guide, /confirm demo-1/);
  assert.doesNotMatch(guide, /editor-demo/);

  for (const type of ["commonjs", "module"]) {
    const parent = temp(t);
    writeFileSync(join(parent, "package.json"), JSON.stringify({ type }));
    const extension = join(parent, "my extension");
    mkdirSync(extension);
    for (const name of ["gh-first-worker", "invoice-tasks.json", "vendor"]) {
      cpSync(join(root, name), join(extension, name), { recursive: true });
    }
    const app = join(parent, "my app");
    mkdirSync(join(app, ".vscode"), { recursive: true });
    writeFileSync(join(app, ".vscode/tasks.json"), "original\n");
    const extensionBefore = snapshot(extension);
    const appBefore = snapshot(app);

    const output = succeeded(exec(join(extension, "gh-first-worker"), ["invoice", "--vscode"], app));
    assert.match(output, /Open the invoice-worker directory itself.*review .* before running them/);
    assert.match(output, /editor-demo/);
    assert.doesNotMatch(output, /demo-1/);
    const project = join(app, "invoice-worker");
    assert.deepEqual(readFileSync(join(project, ".vscode/tasks.json")),
      readFileSync(join(root, "invoice-tasks.json")));
    // The same files as a plain setup means that no queue was created.
    assert.deepEqual(readdirSync(project, { recursive: true }).sort(),
      [...plainFiles, ".vscode", ".vscode/tasks.json"].sort());
    assert.deepEqual(snapshot(app).filter(([path]) => !path.startsWith(project)), appBefore);
    assert.deepEqual(snapshot(extension), extensionBefore);
  }
});

test("the five editor tasks are manual and finish one saved invoice", (t) => {
  const cwd = temp(t);
  succeeded(run(cwd, ["invoice", "--vscode"]));
  const app = join(cwd, "invoice-worker");
  const { tasks } = JSON.parse(readFileSync(join(app, ".vscode/tasks.json"), "utf8"));
  const labels = [
    "primitive-preview", "primitive-save", "primitive-confirm", "primitive-run-saved", "primitive-read-saved",
  ];
  assert.deepEqual(tasks.map((task) => task.label).sort(), labels.toSorted());

  // Run a task as VS Code would, with invoice-worker open as the workspace.
  const runTask = (label) => {
    const task = tasks.find((item) => item.label === label);
    assert.equal(task.type, "process");
    assert.equal(task.command, "node");
    assert.notEqual(task.runOptions?.runOn, "folderOpen");
    assert.equal(task.dependsOn, undefined);
    const args = task.args.map((arg) => arg.replaceAll("${workspaceFolder}", app));
    const flag = args.indexOf("--input-file");
    assert.notEqual(flag, -1, label);
    assert.equal(resolve(app, args[flag + 1]), join(app, "sample.json"));
    if (label !== "primitive-preview") assert.ok(args.includes("editor-demo"), label);
    return succeeded(exec(task.command, args, app));
  };
  runTask("primitive-preview");
  runTask("primitive-save");
  assert.match(runTask("primitive-confirm"), /"pending"/);
  runTask("primitive-run-saved");
  assert.match(runTask("primitive-confirm"), /"succeeded"/);
  const answer = runTask("primitive-read-saved");
  assert.match(answer, /"count":\s*3\b/);
  assert.match(answer, /"total":\s*250\b/);
});

test("the generated editor guide checks the task's invoice after a lost reply", (t) => {
  const cwd = temp(t);
  succeeded(run(cwd, ["invoice", "--vscode"]));
  const app = join(cwd, "invoice-worker");
  const guide = readFileSync(join(app, "first-job/README.md"), "utf8");
  const { tasks } = JSON.parse(readFileSync(join(app, ".vscode/tasks.json"), "utf8"));
  const save = tasks.find(task => task.label === "primitive-save");
  succeeded(exec(save.command, save.args, app)); // Discard the receipt.
  const check = JSON.parse(guide.match(/```json\n(\["first-job\/worker\.mjs", "confirm", .*\])/)[1]);
  const confirmed = JSON.parse(succeeded(exec("node", check, app)));
  assert.deepEqual(confirmed, { id: "editor-demo", status: "pending" });
  assert.doesNotMatch(guide, /demo-1/);
  assert.match(guide, /primitive-confirm.*check the saved request/);
  assert.ok(guide.indexOf("primitive-confirm") < guide.indexOf("check-module"));
  const sample = readFileSync(join(app, "sample.json"));
  const command = guide.match(/node (first-job\/worker\.mjs work-checked \S+) < sample\.json/)[1];
  succeeded(exec("node", command.split(" "), app, sample));
  assert.equal(JSON.parse(succeeded(exec("node", check, app))).status, "succeeded");
  const summary = succeeded(exec("node", ["first-job/worker.mjs", "summary"], app));
  assert.deepEqual(JSON.parse(summary), { pending: 0, completed: 1 });
});

test("invoice --vscode passes the plain invoice arguments and an empty environment", (t) => {
  const extension = stubEditorExtension(t, `${stubProject(t)}
writeFileSync("child.json", JSON.stringify({ args: process.argv.slice(2), env: Object.keys(process.env) }));`);
  const cwd = temp(t);
  succeeded(run(cwd, ["invoice", "--vscode"], extension));
  const child = JSON.parse(readFileSync(join(cwd, "child.json"), "utf8"));
  assert.deepEqual(child.args, ["--init", "--example"]);
  assert.deepEqual(child.env.filter((name) => name !== "__CF_USER_TEXT_ENCODING"), []);
});

test("invoice --vscode stops before setup on an existing destination or missing tasks", (t) => {
  const source = 'console.log("CHILD STARTED");';
  const extension = stubEditorExtension(t, source);
  for (const [prepare, message, from = extension] of [
    [(path) => mkdirSync(path), /already exists/],
    [(path) => writeFileSync(path, "original\n"), /already exists/],
    [(path) => symlinkSync("missing", path), /already exists/],
    [(path) => { mkdirSync(path + "-target"); symlinkSync("invoice-worker-target", path); }, /already exists/],
    [() => {}, /Could not read the bundled VS Code tasks \(ENOENT\)/, stubExtension(t, source)],
  ]) {
    const cwd = temp(t);
    prepare(join(cwd, "invoice-worker"));
    const before = snapshot(cwd);
    const result = run(cwd, ["invoice", "--vscode"], from);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, message);
    assert.deepEqual(snapshot(cwd), before);
  }
});

test("invoice --vscode reports failures and leaves what setup created", (t) => {
  const original = stubProject(t);
  const partial = /setup reported success, but adding the VS Code tasks failed[^]*Nothing was removed/;
  for (const [change, status, message] of [
    ['console.error("setup failed"); process.exitCode = 7;', 7, /^setup failed\n$/],
    ['process.kill(process.pid, "SIGKILL"); setInterval(() => {}, 1000);', 1, /Setup did not finish \(SIGKILL\)/],
    ['writeFileSync("invoice-worker/first-job/README.md", "changed");', 1, partial],
    ['mkdirSync("invoice-worker/.vscode");', 1, partial],
    ['mkdirSync("invoice-worker/.vscode"); writeFileSync("invoice-worker/.vscode/tasks.json", "original");', 1, partial],
    ['symlinkSync("missing", "invoice-worker/.vscode");', 1, partial],
    ['mkdirSync("other"); symlinkSync("../other", "invoice-worker/.vscode");', 1, partial],
    ['renameSync("invoice-worker", "other"); symlinkSync("other", "invoice-worker");', 1, partial],
    ['renameSync("invoice-worker/first-job", "other"); symlinkSync("../other", "invoice-worker/first-job");', 1, partial],
    ['renameSync("invoice-worker/sample.json", "other"); symlinkSync("../other", "invoice-worker/sample.json");', 1, partial],
    ['rmSync("invoice-worker/first-job/worker.mjs");', 1, partial],
    ['rmSync("invoice-worker", { recursive: true });', 1, partial],
  ]) {
    const extension = stubEditorExtension(t, original + change);
    // A plain invoice shows exactly what the same setup leaves behind.
    const [plain, editor] = [["invoice"], ["invoice", "--vscode"]].map((args) => {
      const cwd = temp(t);
      const result = run(cwd, args, extension);
      return { result, files: snapshot(cwd).map(([path, text]) => [relative(cwd, path), text]) };
    });
    assert.equal(editor.result.status, status, change);
    assert.match(editor.result.stderr, message, change);
    assert.equal(editor.result.stdout, "", change);
    assert.deepEqual(editor.files, plain.files, change);
  }
});

test("the generated revision command can use a new .mts file in a nested CommonJS package", (t) => {
  const app = temp(t);
  addReport(app, "export function buildReport(count: number) { return Math.ceil(count / 12); }\n");
  writeFileSync(join(app, "src/package.json"), '{"type":"commonjs"}\n');
  succeeded(run(app, ["init", spec, "--separate-state"]));
  const original = join(app, "first-job");
  const before = snapshot(original);
  const failed = exec(process.execPath, ["first-job/worker.mjs", "check-module"], app);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /--init --from FILE#EXPORT --name LABEL --separate-state/);

  cpSync(join(app, "src/report.ts"), join(app, "src/tray plan.mts"));
  const entry = "./src/tray plan.mts#buildReport";
  const args = ["--init", "--from", entry, "--name", "bakery", "--separate-state"];
  succeeded(run(app, args));
  const worker = "first-job-bakery/worker.mjs";
  assert.equal(JSON.parse(succeeded(exec(process.execPath, [worker, "check-module"], app))).status, "loaded");
  assert.equal(existsSync(join(app, "first-job-bakery/state/requests.sqlite")), false);
  assert.deepEqual(snapshot(original), before);
});

test("init creates files without importing the module", (t) => {
  const source = `import { writeFileSync } from "node:fs";
writeFileSync(new URL("../imported", import.meta.url), "yes");
throw new Error("Module was imported.");
export function buildReport() { return 1; }
`;
  for (const flags of [[], ["--separate-state"]]) {
    const app = temp(t);
    addReport(app, source);
    succeeded(run(app, ["init", spec, ...flags]));
    assert.deepEqual(readdirSync(app).sort(), ["first-job", "package.json", "src"]);
    for (const file of ["job.json", "worker.mjs", "save-text.mjs"]) assert.ok(existsSync(join(app, "first-job", file)), file);
    assert.equal(readFileSync(join(app, "src/report.ts"), "utf8"), source);
    if (flags.length) assert.deepEqual(readdirSync(join(app, "first-job/state")), [".gitignore"]);
    else assert.equal(existsSync(join(app, "first-job/state")), false);
    // Prove that loading this module would have left a marker.
    assert.notEqual(exec(process.execPath, ["src/report.ts"], app).status, 0);
    assert.ok(existsSync(join(app, "imported")));
  }
});

test("timeout advice keeps the named queue inside its original app", (t) => {
  const host = temp(t);
  const nested = join(host, "report-worker");
  mkdirSync(nested);
  for (const app of [host, nested]) {
    addReport(app, "export function buildReport(n: number) { return n * 2; }\n");
    succeeded(run(app, ["init", spec, "--name", "v2"]));
  }
  const other = "first-job-v2/worker.mjs";
  const worker = "report-worker/" + other;
  const read = (file, action, input) =>
    JSON.parse(succeeded(exec(process.execPath, [file, action, "same"], host, input)));
  read(other, "request", "3");
  read(worker, "request", "5");
  const timeout = exec(process.execPath, [worker, "work-checked", "same", "--timeout-ms", "1"], host, "5");
  assert.equal(timeout.status, 1);
  assert.deepEqual(timeout.stderr.split("\n").filter(line => line.startsWith("node ")), [
    "node " + worker + " confirm ID < original.json",
    "node " + worker + " work-checked ID --timeout-ms N < original.json",
  ]);
  assert.equal(read(other, "confirm", "5").status, "conflict");
  assert.equal(read(worker, "confirm", "5").status, "pending");
  assert.equal(read(worker, "work-checked", "5").status, "succeeded");
  assert.equal(read(worker, "result-checked", "5"), 10);
  assert.equal(read(other, "confirm", "3").status, "pending");
});

test("confirm requires the original queue and distinguishes pending, success and conflict", (t) => {
  const app = temp(t);
  addReport(app, 'export function buildReport() { return "private result"; }');
  const input = '[1]\n';
  const sample = join(app, "input.json");
  writeFileSync(sample, input);
  const check = (...flags) => {
    const before = snapshot(app);
    const result = run(app, ["confirm", "same", "input.json", ...flags]);
    assert.deepEqual(snapshot(app), before);
    assert.doesNotMatch(result.stderr + result.stdout, /private (?:result|worker|calculation)|\[1\]/);
    if (result.status !== 0 && result.stdout) assert.equal(JSON.parse(result.stdout).status, "conflict");
    return result;
  };
  const named = ["--name", "v2"];
  succeeded(run(app, ["init", spec]));
  assert.equal(check("--default").status, 1); // No SQLite file yet.
  const act = (dir, action) =>
    succeeded(exec(process.execPath, [dir + "/worker.mjs", action, "same"], app, input));
  act("first-job", "request");
  act("first-job", "work-checked");
  assert.equal(check(...named).status, 1); // Never fall back to the completed request.
  succeeded(run(app, ["init", spec, ...named, "--separate-state"]));
  succeeded(exec(process.execPath, ["first-job-v2/worker.mjs", "prepare-state"], app));
  act("first-job-v2", "request");
  writeFileSync(join(app, "src/report.ts"), 'throw Error("private calculation");');
  assert.equal(check().status, 2);
  assert.deepEqual(JSON.parse(succeeded(check("--default"))),
    { worker: "first-job", id: "same", status: "succeeded" });
  assert.deepEqual(JSON.parse(succeeded(check(...named))),
    { worker: "first-job-v2", id: "same", status: "pending" });
  writeFileSync(sample, input.trim());
  const conflict = check(...named);
  assert.equal(conflict.status, 1);
  assert.deepEqual(JSON.parse(conflict.stdout), { worker: "first-job-v2", id: "same", status: "conflict" });
  writeFileSync(sample, input);
  const dir = join(app, "first-job-v2");
  const checker = join(dir, "check-job-input.mjs");
  const original = readFileSync(checker);
  writeFileSync(checker, original + "\n");
  assert.match(check(...named).stderr, /worker differs/);
  writeFileSync(checker, original);
  writeFileSync(join(dir, "worker.mjs"), 'console.log("private worker");');
  assert.match(check(...named).stderr, /worker differs/);
});

test("save a finished string from the original worker, even when both queues share an ID", (t) => {
  const app = temp(t);
  const input = '[5]\n';
  const csv = 'name,count\r\n"café, tea",5';
  addReport(app, [
    'export function buildReport() { return "original"; }',
    'export function asCsv([n]: number[]) { return \'name,count\\r\\n"café, tea",\' + n; }',
  ].join("\n"));
  writeFileSync(join(app, "sample.json"), input);
  succeeded(run(app, ["init", spec]));
  succeeded(run(app, ["init", "./src/report.ts#asCsv", "--name", "v2", "--separate-state"]));
  const original = "first-job";
  const named = "first-job-v2";
  const worker = (dir, action) =>
    succeeded(exec(process.execPath, [dir + "/worker.mjs", action, "demo-1"], app, input));
  const save = (dir, file) =>
    exec(process.execPath, [dir + "/save-text.mjs", "demo-1", "sample.json", file], app);
  const usage = exec(process.execPath, [named + "/save-text.mjs"], app);
  assert.equal(usage.status, 2);
  assert.match(usage.stderr, /node first-job-v2\/save-text\.mjs /);
  worker(original, "request");
  worker(original, "work-checked");
  succeeded(exec(process.execPath, [named + "/worker.mjs", "prepare-state"], app));
  worker(named, "request");

  // The default worker has a result. The selected one is still pending.
  const output = join(app, "report.csv");
  const check = (file = "report.csv", flags = ["--name", "v2"]) => {
    const before = snapshot(app);
    const result = run(app, ["check-text", "demo-1", "sample.json", file, ...flags]);
    assert.deepEqual(snapshot(app), before);
    assert.doesNotMatch(result.stderr, /café|private-detail|\n\s+at /);
    if (result.status !== 0) assert.equal(result.stdout, "");
    return result;
  };
  assert.equal(check().status, 1); // Pending, no file.
  assert.equal(save(named, "report.csv").status, 1);
  assert.equal(existsSync(output), false);
  worker(named, "work-checked"); // Discard the reply.
  writeFileSync(join(app, "sample.json"), input.trim());
  assert.equal(save(named, "report.csv").status, 1);
  assert.equal(existsSync(output), false);
  writeFileSync(join(app, "sample.json"), input);
  const receipt = JSON.parse(succeeded(save(named, "report.csv")));
  assert.deepEqual(receipt, {
    status: "saved", file: "report.csv", bytes: Buffer.byteLength(csv), sha256: hash("sha256", csv),
  });
  assert.equal(lstatSync(output).mode & 0o777, 0o600);
  assert.equal(readFileSync(output, "utf8"), csv);
  assert.equal(save(original, "report.csv").status, 1);
  assert.equal(readFileSync(output, "utf8"), csv);
  succeeded(save(original, "answer.txt"));
  assert.equal(readFileSync(join(app, "answer.txt"), "utf8"), "original");

  // Recover the file receipt without calling either app function or saving again.
  writeFileSync(join(app, "src/report.ts"), 'throw Error("private-detail");');
  assert.deepEqual(JSON.parse(succeeded(check())), { ...receipt, status: "verified" });
  assert.equal(JSON.parse(succeeded(check("answer.txt", []))).status, "verified");
  assert.equal(check("report.csv", []).status, 1); // Same ID and input, wrong worker.
  assert.equal(check("absent.csv").status, 1);
  symlinkSync("report.csv", join(app, "link.csv"));
  assert.equal(check("link.csv").status, 1);
  writeFileSync(output, csv.replace("\r\n", "\n"));
  assert.equal(check().status, 1);
  writeFileSync(output, csv);
  writeFileSync(join(app, "sample.json"), input.trim());
  assert.equal(check().status, 1);
  writeFileSync(join(app, "sample.json"), input);
  const checker = join(app, named, "check-job-input.mjs");
  const originalChecker = readFileSync(checker);
  writeFileSync(checker, originalChecker + "\n");
  assert.match(check().stderr, /worker differs/);
  writeFileSync(checker, originalChecker);
  writeFileSync(join(app, named, "worker.mjs"), 'console.log("private-detail");');
  assert.match(check().stderr, /worker differs/);
});

test("check links a job without running its top-level throw", (t) => {
  const app = temp(t);
  addReport(app, `type Line = { cents: number };
if (!process.env.REPORT_BUCKET) throw new Error("REPORT_BUCKET is required.");
export async function buildReport(lines: Line[]) {
  return { count: lines.length, total: lines.reduce((sum, line) => sum + line.cents, 0) };
}
`);
  const before = snapshot(app);
  succeeded(run(app, ["check", spec]));
  assert.deepEqual(snapshot(app), before);
  // Prove that loading this module would have thrown.
  const loaded = exec(process.execPath, ["src/report.ts"], app);
  assert.notEqual(loaded.status, 0);
  assert.match(loaded.stderr, /REPORT_BUCKET is required/);
});

test("check fails on a missing export or a static import without running either file", (t) => {
  const marker = 'process.getBuiltinModule("node:fs").writeFileSync("imported", "yes");\n';
  for (const source of [
    marker + "export function other() { return 1; }\n",
    'import { total } from "./total.ts";\nexport function buildReport() { return total; }\n',
  ]) {
    const app = temp(t);
    addReport(app, source);
    writeFileSync(join(app, "src/total.ts"), marker + "export const total = 1;\n");
    const before = snapshot(app);
    const result = run(app, ["check", spec]);
    assert.equal(result.status, 1, result.stderr);
    assert.deepEqual(snapshot(app), before);
    // Prove that running the entry would have left a marker.
    succeeded(exec(process.execPath, ["src/report.ts"], app));
    assert.ok(existsSync(join(app, "imported")));
  }
});

test("check rejects a saved entry that changed after init", (t) => {
  const app = temp(t);
  const source = "export function buildReport() { return 1; }\n";
  addReport(app, source);
  succeeded(run(app, ["init", spec]));
  const saved = snapshot(app);
  succeeded(run(app, ["check"]));
  assert.deepEqual(snapshot(app), saved);

  writeFileSync(join(app, "src/report.ts"), source.replace("1", "2"));
  const edited = snapshot(app);
  const result = run(app, ["check"]);
  assert.equal(result.status, 1, result.stderr);
  // The edited file still links, so only the saved binding is stale.
  succeeded(run(app, ["check", spec]));
  assert.deepEqual(snapshot(app), edited);

  writeFileSync(join(app, "src/report.ts"), source);
  succeeded(run(app, ["check"]));
});

test("where uses the supplied facts, leaves an existing worker alone and ignores stdin for --demo", (t) => {
  const cwd = temp(t);
  mkdirSync(join(cwd, "first-job"));
  writeFileSync(join(cwd, "first-job/worker.mjs"), 'throw Error("unexpected worker");');
  const before = snapshot(cwd);
  const facts = {
    existingQueueMeetsDeadline: false, mayRunInRequest: false, mayRunInBrowser: false,
    sharedPrivateDisk: false, calculation: "standalone_typescript", jobSize: "small", data: "non_sensitive",
  };
  const demo = JSON.parse(succeeded(run(cwd, ["where", "--demo"], root, "synthetic-secret")));
  assert.equal(demo.path, "local_worker");
  for (const [changes, expected] of [
    [{}, "compare_hosted"],
    [{ calculation: "other" }, "database_queue"],
    [{ data: "unknown" }, "database_queue"],
    [{ jobSize: "unknown" }, "database_queue"],
    [{ sharedPrivateDisk: true }, "local_worker"],
    [{ mayRunInBrowser: true }, "browser"],
    [{ mayRunInRequest: true }, "inline"],
    [{ existingQueueMeetsDeadline: true, mayRunInRequest: true }, "existing_queue"],
  ]) {
    const input = JSON.stringify({ ...facts, ...changes });
    const result = JSON.parse(succeeded(run(cwd, ["where"], root, input)));
    assert.equal(result.path, expected);
    assert.ok(result.reason && result.nextCheck && result.guide);
    if (expected === "local_worker") assert.deepEqual(result, demo);
  }
  assert.deepEqual(snapshot(cwd), before);
});

test("the forecast keeps a lost HTTP reply separate from the terminal sample", (t) => {
  const cwd = temp(t);
  const help = succeeded(run(cwd, ["--help"]));
  assert.ok(help.includes("printf '0,90000\\n' | gh first-worker size 10000 1"));
  const timing = JSON.parse(succeeded(run(cwd, ["size", "10000", "1"], root, "0,90000\n")));
  assert.equal(timing.lateEvenWithoutWaiting, 1);
  const facts = JSON.parse(help.match(/\{"existingQueueMeetsDeadline":[^}]+\}/)[0]);
  facts.sharedPrivateDisk = false;
  assert.equal(JSON.parse(succeeded(run(cwd, ["where"], root, JSON.stringify(facts)))).path, "compare_hosted");
  assert.deepEqual(readdirSync(cwd), []);

  const setup = succeeded(run(cwd, ["forecast"]));
  assert.doesNotMatch(setup, /primitive-first-worker|--stage-job|--compare-job|--init --forecast/);
  assert.match(setup, /route-demo-1.*node route-demo\.mjs read/s);
  assert.ok(setup.includes("gh first-worker stage demo-1 measure review < sample.json"));
  assert.ok(setup.includes("gh first-worker compare review < sample.json"));

  const app = join(cwd, "forecast-worker");
  const input = readFileSync(join(app, "sample.json"));
  const route = (action) => succeeded(exec(process.execPath, ["route-demo.mjs", action], app));
  const worker = (action, id) => exec(process.execPath, ["first-job/worker.mjs", action, id], app, input);
  route("save"); // Drop the reply. The terminal ID cannot recover it.
  assert.equal(worker("confirm", "demo-1").status, 1);
  const pending = route("read");
  assert.ok(pending.startsWith("202 "));
  assert.deepEqual(JSON.parse(pending.slice(4)), { status: "pending" });

  // Even with identical bytes in both requests, finish only the HTTP one.
  succeeded(worker("request", "demo-1"));
  succeeded(worker("work-checked", "route-demo-1"));
  const read = route("read");
  assert.ok(read.startsWith("200 "));
  assert.deepEqual(JSON.parse(read.slice(4)), {
    status: "succeeded", result: { trials: 10000, stockouts: 623, totalShortfall: 9774 },
  });
  assert.deepEqual(JSON.parse(succeeded(worker("confirm", "demo-1"))), { id: "demo-1", status: "pending" });
  succeeded(run(app, ["stage", "route-demo-1", "measure", "review"], root, input));
  const compared = JSON.parse(succeeded(run(app, ["compare", "review"], root, input)));
  assert.equal(compared.matchesSavedResult, true);
  assert.equal(compared.mode, "local");
});

test("where accepts the help example at 4 KiB and rejects one extra byte", (t) => {
  const cwd = temp(t);
  const help = succeeded(run(cwd, ["--help"]));
  const example = help.match(/\{"existingQueueMeetsDeadline":[^}]+\}/)[0];
  const input = example.padEnd(4096);
  assert.equal(JSON.parse(succeeded(run(cwd, ["where"], root, input))).path, "local_worker");
  const tooLong = run(cwd, ["where"], root, input + " ");
  assert.equal(tooLong.status, 2);
  assert.equal(tooLong.stdout, "");
  assert.match(tooLong.stderr, /4 KiB/);
});

test("where refuses malformed or incomplete answers without echoing input or starting work", (t) => {
  const cwd = temp(t);
  for (const input of [
    "", "synthetic-secret", '{"data":"synthetic-secret"}', '{"data":"unknown","data":"synthetic-secret"}',
    Buffer.from([0xff]), "synthetic-secret".padEnd(4097),
  ]) {
    const result = run(cwd, ["where"], root, input);
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout, "");
    assert.ok(result.stderr);
    assert.doesNotMatch(result.stderr, /synthetic-secret/);
  }
  assert.deepEqual(readdirSync(cwd), []);
});

test("where reports an interrupted check without suggesting setup", (t) => {
  const extension = stubExtension(t, 'process.kill(process.pid, "SIGKILL"); setInterval(() => {}, 1000);');
  const result = run(temp(t), ["where", "--demo"], extension);
  assert.equal(result.status, 1);
  assert.equal(result.stderr, "The placement check did not finish (SIGKILL).\n");
});

test("size rejects bad arguments without starting a child or echoing them", (t) => {
  const extension = stubExtension(t, 'console.log("CHILD STARTED");');
  const cwd = temp(t);
  const bad = ["", "0", "01", "-1", "+1", "1.0", "1e1", "0x1", " 1", "1 ", "1\n", "1,0", "١", "synthetic-secret"];
  for (const args of [
    [], ["60000"], ["--demo"], ["60000", "--demo"], ["--demo", "60000", "4"], ["60000", "--demo", "4"],
    ["60000", "4", ""], ["60000", "4", "--demo", "--demo"], ["60000", "4", "--demo=true"], ["60000", "4", "--demo\n"],
    ["60000", "4", "--json"], ["60000", "4", "timings.csv"], ["86400001", "4"], ["100000000", "4"],
    ["60000", "65"], ["60000", "100"],
    ["60000", "4", "--timing-log", "--demo"], ["60000", "4", "--timing-log", "timings.ndjson"],
    ["60000", "4", "--trial-arrivals"], ["60000", "4", "--trial-arrivals", "0,0", "--demo"],
    ...["", "0,", "0,,1", "0,-1", "--demo", "synthetic-secret", "0,".repeat(128) + "0"]
      .map(value => ["60000", "4", "--trial-arrivals", value]),
    ...bad.flatMap((value) => [[value, "4"], ["60000", value], [value, "4", "--demo"]]),
  ]) {
    const result = run(cwd, ["size", ...args], extension, "synthetic-secret\n");
    assert.equal(result.status, 2, JSON.stringify(args));
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /^Unsupported arguments\.\n\nUsage:/);
    assert.doesNotMatch(result.stderr, /synthetic-secret/);
  }
  assert.equal(run(cwd, ["--size", "60000", "4"], extension).status, 2);
  assert.deepEqual(readdirSync(cwd), []);
});

test("--check-input, where and size pass stdin only for custom inputs and always use an empty environment", (t) => {
  const extension = stubEditorExtension(t, `${stubProject(t)}
import { readFileSync } from "node:fs";
writeFileSync("child.json", JSON.stringify({
  args: process.argv.slice(2), env: Object.keys(process.env), input: readFileSync(0, "utf8"),
}));`);
  const timings = "0,100\n10,100\n";
  for (const [args, expected, input = ""] of [
    [["--check-input"], ["--check-input"], timings],
    [["where"], ["--where"], timings],
    [["where", "--demo"], ["--where", "--demo"]],
    [["size", "1", "1"], ["--size", "1", "1"], timings],
    [["size", "86400000", "64"], ["--size", "86400000", "64"], timings],
    [["size", "60000", "4", "--demo"], ["--size", "60000", "4", "--demo"]],
    [["size", "45000", "2", "--timing-log"], ["--size", "45000", "2", "--timing-log"], timings],
    [["size", "120000", "2", "--trial-arrivals", "0,0"], ["--size", "120000", "2", "--trial-arrivals", "0,0"], timings],
    [["invoice"], ["--init", "--example"]],
    [["invoice", "--vscode"], ["--init", "--example"]],
    [["forecast"], ["--init", "--forecast"]],
    [["csv"], ["--init"]],
    [["postgres"], ["--init", "--postgres"]],
    [["postgres", "--tanstack"], ["--init", "--postgres", "--tanstack"]],
    [["postgres", "--nextjs"], ["--init", "--postgres", "--nextjs"]],
    [["postgres", "--report", "./src/bills.mts#run"], ["--init", "--postgres", "--report", "./src/bills.mts#run"]],
    [["init", spec], ["--init", "--from", spec]],
    [["init", spec, "--name", "v2"], ["--init", "--from", spec, "--name", "v2"]],
    [["init", spec, "--name", "v2", "--separate-state"], ["--init", "--from", spec, "--name", "v2", "--separate-state"]],
    [["init", spec, "--separate-state"], ["--init", "--from", spec, "--separate-state"]],
    [["--init", "--from", spec, "--name", "v2"], ["--init", "--from", spec, "--name", "v2"]],
    [["--init", "--from", spec, "--name", "v2", "--separate-state"], ["--init", "--from", spec, "--name", "v2", "--separate-state"]],
    [["check"], ["--check-entry"]],
    [["check", spec], ["--check-entry", spec]],
  ]) {
    const cwd = temp(t);
    succeeded(run(cwd, args, extension, timings));
    const child = JSON.parse(readFileSync(join(cwd, "child.json"), "utf8"));
    assert.deepEqual(child.args, expected);
    assert.equal(child.input, input, args.join(" "));
    assert.deepEqual(child.env.filter((name) => name !== "__CF_USER_TEXT_ENCODING"), []);
  }
});

test("size reports a simulation that did not finish", (t) => {
  const extension = stubExtension(t, 'process.kill(process.pid, "SIGKILL"); setInterval(() => {}, 1000);');
  const result = run(temp(t), ["size", "60000", "4", "--demo"], extension);
  assert.equal(result.status, 1);
  assert.equal(result.stderr, "The simulation did not finish (SIGKILL).\n");
});

test("size simulates the demo and piped timings under CJS and ESM parents, without writing files", (t) => {
  for (const type of ["commonjs", "module"]) {
    const parent = temp(t);
    writeFileSync(join(parent, "package.json"), JSON.stringify({ type }));
    const extension = join(parent, "my extension");
    mkdirSync(extension);
    for (const name of ["gh-first-worker", "vendor"]) {
      cpSync(join(root, name), join(extension, name), { recursive: true });
    }
    const app = join(parent, "my app");
    mkdirSync(app);
    const before = snapshot(parent);
    const size = (args, input) => {
      const output = succeeded(exec(join(extension, "gh-first-worker"), ["size", ...args], app, input));
      return JSON.parse(output);
    };

    // The demo ignores stdin, even when it is not valid CSV.
    const demo = size(["60000", "4", "--demo"], "synthetic-secret\n");
    assert.equal(demo.count, 6);
    assert.equal(demo.firstOnTimeSlots, 3);
    assert.equal(demo.comparisons[1].maxTotalMs, 62000);
    assert.equal(demo.comparisons[2].maxTotalMs, 45000);
    assert.doesNotMatch(JSON.stringify(demo), /synthetic-secret/);

    // With one slot the second job waits 90 ms and finishes 190 ms after arrival.
    const pairs = "0,100\n10,100\n";
    const enough = size(["250", "2"], pairs);
    assert.equal(enough.firstOnTimeSlots, 1);
    assert.equal(enough.lateEvenWithoutWaiting, 0);
    assert.equal(enough.comparisons[0].maxTotalMs, 190);
    assert.equal(size(["150", "2"], pairs).firstOnTimeSlots, 2);

    // A longer run than the deadline cannot be fixed by adding a slot.
    const tooLong = size(["150", "2"], "0,200\n10,100\n");
    assert.equal(tooLong.lateEvenWithoutWaiting, 1);
    assert.equal(tooLong.firstOnTimeSlots, null);
    assert.deepEqual(snapshot(parent), before);
  }
});

test("size replays completed attempts in arrival order without charging the recorded wait twice", (t) => {
  const cwd = temp(t);
  const args = ["size", "45000", "2", "--timing-log"];
  const log = `{"arrivedAtMs":1800000005000,"startedAtMs":1800000017000,"finishedAtMs":1800000032000}
{"arrivedAtMs":1800000000000,"startedAtMs":1800000000000,"finishedAtMs":1800000040000}
`;
  const output = succeeded(run(cwd, args, root, log));
  const summary = JSON.parse(output);
  assert.deepEqual(summary.observed, { maxWaitMs: 12000, maxTotalMs: 40000, lastFinishMs: 40000 });
  assert.equal(summary.firstOnTimeSlots, 2);
  assert.deepEqual(summary.comparisons.map(c => [c.late, c.maxTotalMs]), [[1, 50000], [0, 40000]]);
  assert.doesNotMatch(output, /1800000005000/);

  const bad = run(cwd, args, root, log + '["synthetic-secret"]\n');
  assert.equal(bad.status, 2);
  assert.equal(bad.stdout, "");
  assert.match(bad.stderr, /row 3/);
  assert.doesNotMatch(bad.stderr, /synthetic-secret/);
  assert.deepEqual(readdirSync(cwd), []);
});

test("size accepts timed try-app output without printing the results or keeping a queue", (t) => {
  const app = temp(t);
  addReport(app, 'export function buildReport() { return "synthetic-secret"; }');
  const before = snapshot(app);
  const trial = () => succeeded(run(app, ["try-app", spec, "--run-trusted", "--timing"], root, "{}\n"));
  const first = trial(), second = trial();
  const args = ["size", "120000", "2", "--trial-arrivals", "0,0"];
  const sized = run(app, args, root, first + second);
  const report = JSON.parse(succeeded(sized));
  const times = [first, second].map(line => Math.max(1, Math.ceil(JSON.parse(line).calculationMs)));
  assert.equal(report.count, 2);
  assert.equal(report.comparisons[0].maxTotalMs, times[0] + times[1]);
  assert.equal(report.comparisons[1].maxTotalMs, Math.max(...times));
  assert.doesNotMatch(sized.stdout + sized.stderr, /synthetic-secret/);
  const incomplete = run(app, args, root, first);
  assert.equal(incomplete.status, 2);
  assert.equal(incomplete.stdout, "");
  assert.equal(incomplete.stderr, "Provide exactly one trial record per arrival.\n");
  const invalid = run(app, args, root, first + "synthetic-secret\n");
  assert.equal(invalid.status, 2);
  assert.equal(invalid.stdout, "");
  assert.equal(invalid.stderr, "Pipe one complete line per successful gh first-worker try-app run with --run-trusted --timing.\n");
  assert.deepEqual(snapshot(app), before);
});

test("size the same CSV twice only after checking the expected rows", (t) => {
  const app = temp(t);
  cpSync(join(root, "examples/slow-requests"), app, { recursive: true });
  const sample = readFileSync(join(app, "sample.json"), "utf8");
  const trial = input => run(app, ["try-app", "./check.mts#checkReport", "--run-trusted", "--timing"], root, input);
  const before = snapshot(app);
  const pair = succeeded(trial(sample)) + succeeded(trial(sample));
  for (const line of pair.trimEnd().split("\n")) assert.equal(JSON.parse(line).result, true);
  const sized = run(app, ["size", "120000", "2", "--trial-arrivals", "0,0"], root, pair);
  assert.equal(JSON.parse(succeeded(sized)).count, 2);
  assert.deepEqual(snapshot(app), before);

  // Add a qualifying row, then change one digit without changing the CSV length.
  for (const wrong of ["[90,225,201,335]", "[90,226,200,335]"]) {
    const result = trial(wrong);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /temporary calculation failed/);
    assert.doesNotMatch(result.stderr, /request,ms|calculationMs/);
    assert.deepEqual(snapshot(app), before);
  }
});

test("report late exports in log order, excluding exact deadline matches", async () => {
  const { lateExports } = await import("./examples/slow-requests/late-exports.mts");
  const header = "line,wait_ms,run_ms,total_ms,late_by_ms\n";
  const jobs = [
    { arrivedAtMs: 12000, startedAtMs: 18000, finishedAtMs: 36000 },
    { arrivedAtMs: 0, startedAtMs: 0, finishedAtMs: 24000 },
  ];
  assert.equal(lateExports({ deadlineMs: 24000, jobs }), header);
  assert.equal(lateExports({ deadlineMs: 23999, jobs }), header + "1,6000,18000,24000,1\n2,0,24000,24000,1\n");
  assert.throws(() => lateExports({ deadlineMs: 0, jobs }));
});

test("report late exports from a timing log, then check a saved copy after restart", (t) => {
  const app = temp(t);
  cpSync(join(root, "examples/slow-requests"), app, { recursive: true });
  const log = readFileSync(join(app, "timings.ndjson"), "utf8");
  const prepare = input => exec(process.execPath, ["late-exports.mts", "24000"], app, input);
  const input = "late-input.json", id = "late-1", name = ["--name", "late"];
  const worker = (...args) => exec(process.execPath, ["first-job-late/worker.mjs", ...args], app);
  const confirm = () => run(app, ["confirm", id, input, ...name]);
  const save = () => exec(process.execPath, ["first-job-late/save-text.mjs", id, input, "late.csv"], app);
  const verify = () => run(app, ["check-text", id, input, "late.csv", ...name]);
  const file = join(app, "late.csv");

  const before = snapshot(app);
  for (const invalid of [
    log.replace("37000", "19000"), log.replace("19000", "11999"),
    log.replace("19000", "19000.1"), log.replace("19000", "19000,\"startedAtMs\":19000"),
    log.replace("19000", '19000,"owner":"private-name"'), log.replace("62000", "9007199254740992"),
    log.trimEnd() + "\nnull\n", log.repeat(251),
  ]) {
    const result = prepare(invalid);
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stderr + result.stdout, /private-name/);
  }
  assert.deepEqual(snapshot(app), before);

  succeeded(prepare(log.replaceAll("\n", "\r\n")));
  const saved = readFileSync(join(app, input), "utf8");
  assert.equal(prepare(log.replace("19000", "18000")).status, 1);
  assert.equal(readFileSync(join(app, input), "utf8"), saved);
  succeeded(run(app, ["init", "./late-exports.mts#lateExports", ...name]));
  assert.equal(JSON.parse(succeeded(worker("check-module"))).status, "loaded");
  assert.equal(JSON.parse(succeeded(worker("request", id, "--input-file", input))).status, "pending");
  assert.equal(JSON.parse(succeeded(confirm())).status, "pending");
  assert.equal(JSON.parse(succeeded(worker("work-checked", id, "--input-file", input))).status, "succeeded");
  assert.equal(JSON.parse(succeeded(confirm())).status, "succeeded");
  succeeded(save());
  const csv = "line,wait_ms,run_ms,total_ms,late_by_ms\n3,7000,18000,25000,1000\n4,0,25000,25000,1000\n";
  assert.equal(readFileSync(file, "utf8"), csv);
  const done = snapshot(app);
  assert.equal(save().status, 1);
  assert.equal(JSON.parse(succeeded(verify())).status, "verified");
  assert.deepEqual(snapshot(app), done);
  writeFileSync(join(app, input), saved + " ");
  assert.equal(confirm().status, 1);
  assert.equal(verify().status, 1);
  writeFileSync(join(app, input), saved);
  const damaged = csv.replace("7000", "7001");
  writeFileSync(file, damaged);
  assert.equal(verify().status, 1);
  assert.equal(readFileSync(file, "utf8"), damaged);
});

test("size rejects invalid timings without echoing them or writing files", (t) => {
  const cwd = temp(t);
  for (const input of [
    "synthetic-secret\n", "synthetic-secret,100\n", "0,synthetic-secret\n", "0,100\n10,synthetic-secret\n",
  ]) {
    const result = run(cwd, ["size", "60000", "4"], root, input);
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout, "");
    assert.notEqual(result.stderr, "");
    assert.doesNotMatch(result.stderr, /synthetic-secret/);
  }
  assert.deepEqual(readdirSync(cwd), []);
});

// Run demo with its extension, cwd, TMPDIR and HOME under one private parent.
// Whatever the outcome, nothing under that parent may change.
function runDemo(t, initializer, args = ["demo"], type) {
  const parent = temp(t);
  if (type) writeFileSync(join(parent, "package.json"), JSON.stringify({ type }));
  const [extension, cwd, tmp, home] = ["my extension", "my app", "my tmp", "my home"].map((name) => {
    mkdirSync(join(parent, name));
    return join(parent, name);
  });
  for (const name of ["gh-first-worker", "invoice-tasks.json", "vendor"]) {
    cpSync(join(root, name), join(extension, name), { recursive: true });
  }
  if (initializer !== undefined) writeFileSync(join(extension, vendorEntry), initializer);

  // These are neither valid JSON nor valid code, so using one breaks the run.
  for (const directory of [cwd, join(cwd, "invoice-worker")]) {
    mkdirSync(join(directory, "first-job"), { recursive: true });
    for (const name of ["sample.json", "report.mts", "first-job/job.json", "first-job/worker.mjs"]) {
      writeFileSync(join(directory, name), "synthetic caller file\n");
    }
  }
  writeFileSync(join(tmp, "keep.txt"), "original\n");

  const before = snapshot(parent);
  const result = spawnSync(join(extension, "gh-first-worker"), args, {
    cwd, env: { ...env, TMPDIR: tmp, HOME: home }, input: "synthetic stdin\n", encoding: "utf8", timeout: 60_000,
  });
  assert.deepEqual(snapshot(parent), before);
  return { result, tmp };
}

test("demo finishes the bundled invoice and leaves nothing behind", (t) => {
  const { result } = runDemo(t);
  // Parsing all of stdout also rejects setup output around the JSON.
  assert.deepEqual(JSON.parse(succeeded(result)), {
    id: "demo-1",
    before: "pending",
    after: "succeeded",
    result: { count: 3, total: 250 },
    queue: { pending: 0, completed: 1 },
  });
});

test("demo fails cleanly when setup or the saved job breaks", (t) => {
  const partialSetup = `
if (process.env.GH_TOKEN || process.env.GITHUB_TOKEN || process.env.NODE_OPTIONS) {
  throw new Error("Demo passed parent settings to the initializer.");
}
mkdirSync("invoice-worker");
writeFileSync("invoice-worker/report.mts", "partial");
console.error("synthetic setup failure");
process.exitCode = 7;`;
  // Run the real setup, then make the report throw. Update its pinned digest so the worker can reach it.
  const brokenReport = `
const setup = spawnSync(process.execPath, [${JSON.stringify(join(root, vendorEntry))}, ...process.argv.slice(2)],
  { stdio: "inherit" });
if (setup.status !== 0) throw new Error("The real setup failed.");
const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const report = "invoice-worker/report.mts";
const job = "invoice-worker/first-job/job.json";
const original = readFileSync(report, "utf8");
const broken = 'throw new Error("synthetic report failure");\\n' + original;
writeFileSync(report, broken);
writeFileSync(job, readFileSync(job, "utf8").replaceAll(sha256(original), sha256(broken)));`;

  for (const [name, source] of Object.entries({ partialSetup, brokenReport })) {
    const log = join(temp(t), "initializer-cwd");
    const { result, tmp } = runDemo(t, `import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
${source}
writeFileSync(${JSON.stringify(log)}, process.cwd());
`);
    // The log proves that the planted fault ran, and that it ran inside the private TMPDIR.
    assert.ok(existsSync(log), `${name}: ${result.stderr}`);
    assert.ok(readFileSync(log, "utf8").startsWith(tmp + sep), name);
    assert.ok(result.status > 0, `${name}: status ${result.status}, signal ${result.signal}`);
    assert.doesNotMatch(result.stdout, /"after"|succeeded/, name);
    assert.notEqual(result.stderr, "", name);
    assert.doesNotMatch(result.stderr, /synthetic setup failure|synthetic report failure/);
    assert.ok(!result.stderr.includes(tmp));
  }
});

test("demo refuses to leave temporary work inside the project", (t) => {
  const cwd = temp(t);
  const tmp = join(cwd, "private tmp");
  mkdirSync(tmp);
  const before = snapshot(cwd);
  for (const args of [["demo"], ["demo", "--wait"]]) {
    const result = spawnSync(process.execPath, [join(root, "gh-first-worker"), ...args], {
      cwd, env: { ...env, TMPDIR: tmp }, encoding: "utf8", timeout: 10_000,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /TMPDIR/);
    assert.equal(result.stdout, "");
    assert.deepEqual(snapshot(cwd), before);
  }
});

const waitLine = '{"id":"wait-1","workerReadyBeforeRequest":true,"after":"succeeded",' +
  '"result":{"count":3,"total":250},"queue":{"pending":0,"completed":1}}\n';

// Set up a stub worker that logs each step. Unless the fault is "result", its saved state always
// looks right, so the wrapper must also check the worker's output and exit code.
function waitStub(log, fault = "") {
  const worker = `import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
const [log, fault] = ${JSON.stringify([log, fault])};
const args = process.argv.slice(2);
const serve = args[0] === "serve";
const note = (text) => appendFileSync(log, text + "\\n");
note(args.join(" "));
if (fault) console.error("synthetic-secret");
if (Object.keys(process.env).some((name) => name !== "__CF_USER_TEXT_ENCODING")) note("leaked env");
if (!serve && readFileSync(0).length) note("leaked stdin");
if (serve) {
  writeFileSync(log + ".pid", String(process.pid));
  // Start another Node first, so a request that did not wait for Ready is logged too early.
  spawnSync(process.execPath, ["-e", ""]);
  if (fault === "early exit") process.exit();
  process.on("exit", () => note("stopped"));
  note("ready");
  console.log("Ready. Press Ctrl-C to stop.");
  let polls = 0;
  const timer = setInterval(() => {
    if (!existsSync("saved") && polls++ < 500) return;
    clearInterval(timer);
    console.log(fault === "idle" ? "synthetic-idle" :
      "Completed 1.\\nJob limit reached. Stopped after 1 completed.");
    if (fault === "exit code") process.exitCode = 7;
  }, 10);
} else {
  if (args[0] === "request" && fault === "request") process.exit(7);
  if (args[0] === "request") writeFileSync("saved", "");
  console.log(JSON.stringify({
    request: { id: "wait-1", status: "pending" },
    confirm: { id: "wait-1", status: "succeeded" },
    "result-checked": { count: 3, total: fault === "result" ? 1 : 250 },
    summary: { pending: 0, completed: 1 },
  }[args[0]]));
}`;
  return `import { mkdirSync, writeFileSync } from "node:fs";
mkdirSync("invoice-worker/first-job", { recursive: true });
writeFileSync("invoice-worker/sample.json", "{}");
writeFileSync("invoice-worker/first-job/worker.mjs", ${JSON.stringify(worker)});`;
}

test("demo --wait finishes one job with the real worker, under CJS and ESM parents", (t) => {
  for (const type of ["commonjs", "module"]) {
    assert.equal(succeeded(runDemo(t, undefined, ["demo", "--wait"], type).result), waitLine);
  }
});

test("demo --wait submits after Ready and checks the result after the worker exits", (t) => {
  const log = join(temp(t), "log");
  assert.equal(succeeded(runDemo(t, waitStub(log), ["demo", "--wait"]).result), waitLine);
  const steps = readFileSync(log, "utf8").trimEnd().split("\n");
  const sample = "wait-1 --input-file sample.json";
  assert.deepEqual(steps.slice(0, 4), [
    "serve --max-jobs 1 --idle-timeout-ms 10000 --timeout-ms 5000", "ready", `request ${sample}`, "stopped",
  ]);
  assert.deepEqual(steps.slice(4).sort(), [`confirm ${sample}`, `result-checked ${sample}`, "summary"]);
});

test("demo --wait fails safely and leaves no worker or files behind", (t) => {
  for (const fault of ["early exit", "idle", "exit code", "request", "result"]) {
    const log = join(temp(t), "log");
    const { result, tmp } = runDemo(t, waitStub(log, fault), ["demo", "--wait"]);
    assert.equal(result.status, 1, fault);
    assert.equal(result.stdout, "", fault);
    assert.notEqual(result.stderr, "", fault);
    assert.ok(!/synthetic/.test(result.stderr) && !result.stderr.includes(tmp), fault);
    // The log also proves that the stub ran.
    assert.equal(/^request /m.test(readFileSync(log, "utf8")), fault !== "early exit", fault);
    const pid = Number(readFileSync(log + ".pid", "utf8"));
    assert.throws(() => process.kill(pid, 0), { code: "ESRCH" }, fault);
  }
});

test("--wait is only accepted alone after demo, before any setup", (t) => {
  const marker = join(temp(t), "started");
  const extension = stubExtension(t, `import { writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(marker)}, "");`);
  for (const args of [
    ["--wait"], ["--wait", "demo"], ["demo", "--wait", ""], ["demo", "--wait", "--wait"], ["demo", "--wait", "--json"],
    ["demo", "--wait=true"], ["demo", "--wait\n"], ["invoice", "--wait"], ["forecast", "--wait"], ["init", spec, "--wait"],
    ["check", "--wait"], ["try", spec, "--wait"], ["size", "60000", "4", "--wait"], ["stage", "demo-1", "job", "new", "--wait"],
    ["compare", "new", "--wait"], ["check-preview", "new", "a.json", "b.json", "--wait"],
  ]) {
    const result = run(temp(t), args, extension);
    assert.equal(result.status, 2, JSON.stringify(args));
    assert.equal(result.stdout, "");
    assert.equal(existsSync(marker), false, JSON.stringify(args));
  }
});

// Create an app that already has an unusable first-job/, and a separate empty TMPDIR.
function tryApp(t) {
  const parent = temp(t);
  const [app, tmp] = ["my app", "my tmp"].map((name) => join(parent, name));
  mkdirSync(tmp);
  mkdirSync(join(app, "src/jobs"), { recursive: true });
  mkdirSync(join(app, "first-job"));
  for (const name of ["job.json", "worker.mjs", "keep.txt"]) {
    writeFileSync(join(app, "first-job", name), "synthetic caller file\n");
  }
  writeFileSync(join(app, "package.json"), '{"type":"commonjs"}\n');
  // Sources call note() to log that they ran, with the mode of each entry in TMPDIR.
  const log = join(temp(t), "ran");
  const note = `const fs = process.getBuiltinModule("node:fs");
const note = () => fs.appendFileSync(${JSON.stringify(log)}, fs.readdirSync(${JSON.stringify(tmp)})
  .map((name) => (fs.statSync(${JSON.stringify(tmp + sep)} + name).mode & 0o777).toString(8)).join() + "\\n");
`;
  return { parent, app, tmp, log, note };
}

// Run try with sample.json as stdin. Whatever the outcome, no file may change or remain.
function runTry({ parent, app, tmp }, args, { input = '{"secret":"synthetic-secret"}\n', pipe, extension = root } = {}) {
  const sample = join(app, "sample.json");
  writeFileSync(sample, input);
  const state = () => [snapshot(parent), readdirSync(app, { recursive: true }).sort().map((name) => {
    const { ino, mode, mtimeMs } = lstatSync(join(app, name));
    return [name, ino, mode, mtimeMs];
  })];
  const before = state();
  const stdin = openSync(sample, "r");
  try {
    const result = spawnSync(process.execPath, [join(extension, "gh-first-worker"), "try", ...args], {
      cwd: app, env: { ...env, TMPDIR: tmp }, encoding: "utf8", timeout: 40_000,
      ...(pipe ? { input } : { stdio: [stdin, "pipe", "pipe"] }),
    });
    assert.deepEqual(state(), before);
    return result;
  } finally {
    closeSync(stdin);
  }
}

function tryFailed(result, { parent }, label) {
  assert.ok(result.status > 0, `${label}: status ${result.status}, signal ${result.signal}`);
  assert.equal(result.stdout, "", label);
  assert.notEqual(result.stderr, "", label);
  // Every planted payload, log and error starts with synthetic-. Stack traces are raw child output.
  assert.doesNotMatch(result.stderr, /synthetic-|\n\s+at /, label);
  assert.ok(!result.stderr.includes(parent), label);
}

test("the try-app input hint diagnoses the original bytes without running the report", t => {
  const app = temp(t);
  addReport(app, 'throw Error("do not run"); export function buildReport() {}');
  const initial = snapshot(app);
  const bad = '{"minutes":150,"minutes":75}';
  const trial = run(app, ["try-app", spec], root, bad);
  assert.equal(trial.status, 1);
  assert.match(trial.stderr, /Use --check-input/);
  const check = input => run(app, ["--check-input"], root, input);
  const rejected = check(bad);
  assert.equal(rejected.status, 1);
  assert.equal(rejected.stderr, "");
  assert.doesNotMatch(rejected.stdout, /minutes|150|75/);
  const { ok, error } = JSON.parse(rejected.stdout);
  assert.equal(ok, false);
  assert.deepEqual([error.code, error.line, error.column], ["duplicate", 1, 16]);
  const corrected = '{"minutes":150}\n';
  const result = JSON.parse(succeeded(check(corrected)));
  assert.equal(result.ok, true);
  assert.equal(result.fileBytes, Buffer.byteLength(corrected));
  assert.equal(JSON.parse(succeeded(run(app, ["try-app", spec], root, corrected))).mode, "review");
  assert.deepEqual(snapshot(app), initial);
});

test("try-app reviews the entry first, then resolves a local import without picking up an existing job", t => {
  const app = temp(t);
  const source = `import { hours } from "./hours.ts";
export function buildReport(minutes: number[]) {
  return { hours: hours(minutes), env: ["NODE_OPTIONS", "GH_TOKEN", "GITHUB_TOKEN"].filter(k => k in process.env) };
}`;
  addReport(app, source);
  const helper = join(app, "src/hours.ts");
  const input = "[30,45,75]\n";
  const trial = (...args) => run(app, ["try-app", spec, ...args], root, input);
  // A review neither evaluates a dependency nor claims to pin its contents.
  writeFileSync(helper, 'throw Error("synthetic-error"); export function hours() {}');
  const initial = snapshot(app);
  const review = trial();
  assert.deepEqual(JSON.parse(succeeded(review)), {
    mode: "review", entrySha256: hash("sha256", source), inputBytes: Buffer.byteLength(input), timeoutMs: 30000,
  });
  assert.match(review.stderr, /Entry digest only/);
  assert.deepEqual(snapshot(app), initial);
  for (const flags of [[], ["--timing"]]) {
    const failure = trial("--run-trusted", ...flags);
    assert.equal(failure.status, 1);
    assert.equal(failure.stdout, "");
    assert.doesNotMatch(failure.stderr, /synthetic-error|calculationMs/);
  }
  assert.deepEqual(snapshot(app), initial);

  writeFileSync(helper, "export const hours = (v: number[]) => v.reduce((a, b) => a + b, 0) / 60;");
  succeeded(run(app, ["init", spec]));
  const worker = action => succeeded(exec(process.execPath, ["first-job/worker.mjs", action, "try-1"], app, input));
  worker("request");
  const pending = snapshot(app);
  assert.equal(succeeded(trial()), review.stdout);
  const result = trial("--run-trusted", "--timeout-ms", "120000");
  assert.deepEqual(JSON.parse(succeeded(result)), {
    mode: "temporary", id: "try-1", before: "pending", after: "succeeded", result: { hours: 2.5, env: [] },
    queue: { pending: 0, completed: 1 },
  });
  const timed = trial("--run-trusted", "--timing");
  const { calculationMs, ...reply } = JSON.parse(succeeded(timed));
  assert.ok(Number.isFinite(calculationMs) && calculationMs >= 0);
  assert.deepEqual(reply, JSON.parse(result.stdout));
  assert.equal(timed.stderr, result.stderr);
  assert.deepEqual(snapshot(app), pending);
  assert.deepEqual(JSON.parse(worker("confirm")), { id: "try-1", status: "pending" });
});

test("help says that try runs trusted code without a sandbox", (t) => {
  const output = succeeded(run(temp(t), ["--help"]));
  for (const text of [/trust/i, /sandbox/i, /top[-\s]level/i, /dynamic\s+import/i]) assert.match(output, text);
  assert.match(output, /try .*\[--timeout-ms N\] --input-file/);
  assert.match(output, /--timeout-ms 120000/);
});

test("try runs the developer's own .ts or .mts calculation once and leaves nothing behind", (t) => {
  const input = '{ "label": "Café ☕",  "lines": [{ "cents": 50 }, { "cents": 75 }] }\n';
  for (const [file, pipe] of [["src/report.ts", false], ["src/jobs/report.mts", true]]) {
    const fixture = tryApp(t);
    writeFileSync(join(fixture.app, file), `${fixture.note}
type Sample = { label: string; lines: { cents: number }[] };
export async function buildReport(sample: Sample) {
  note();
  console.log("synthetic-log");
  return {
    count: sample.lines.length,
    label: sample.label,
    leaked: ["GH_TOKEN", "GITHUB_TOKEN", "NODE_OPTIONS"].filter((name) => name in process.env),
    total: sample.lines.reduce((sum, line) => sum + line.cents, 0),
  };
}
`);
    const output = succeeded(runTry(fixture, [`./${file}#buildReport`], { input, pipe }));
    assert.equal(output, JSON.stringify({
      id: "try-1",
      before: "pending",
      after: "succeeded",
      result: { count: 2, label: "Café ☕", leaked: [], total: 125 },
      queue: { pending: 0, completed: 1 },
    }) + "\n");
    // One line means one call. 700 is the only entry in TMPDIR, the private directory.
    assert.equal(readFileSync(fixture.log, "utf8"), "700\n");
  }
});

test("try --input-file reads one reviewed sample instead of stdin", (t) => {
  const fixture = tryApp(t);
  const { app, log, note } = fixture;
  writeFileSync(join(app, "src/report.ts"), note + "note(); export function buildReport(value: string) { return value; }");
  const path = "src/orders today.json";
  const value = "Café,35\n";
  writeFileSync(join(app, path), JSON.stringify(value));
  const result = runTry(fixture, [spec, "--input-file", path], { input: "invalid stdin", pipe: true });
  assert.deepEqual(JSON.parse(succeeded(result)), {
    id: "try-1", before: "pending", after: "succeeded", result: value, queue: { pending: 0, completed: 1 },
  });
  assert.equal(readFileSync(log, "utf8"), "700\n");
});

test("try limits only the calculation for both sample sources", (t) => {
  for (const [limit, fromFile] of [["120000", false], ["3600000", true]]) {
    const fixture = tryApp(t);
    const { app, log, note } = fixture;
    writeFileSync(join(app, "src/report.ts"), note +
      "export function buildReport(value: number) { note(); return value + 1; }");
    const args = [spec, "--timeout-ms", limit];
    if (fromFile) {
      writeFileSync(join(app, "orders.json"), "41");
      args.push("--input-file", "orders.json");
    }
    const result = runTry(fixture, args, { pipe: true, input: fromFile ? "bad stdin" : "41" });
    assert.deepEqual(JSON.parse(succeeded(result)), {
      id: "try-1", before: "pending", after: "succeeded", result: 42, queue: { pending: 0, completed: 1 },
    });
    assert.equal(readFileSync(log, "utf8"), "700\n");
  }
});

test("try gives work-checked its own deadline and removes the timed-out queue", (t) => {
  const fixture = tryApp(t);
  writeFileSync(join(fixture.app, "src/report.ts"), `export async function buildReport(value: unknown) {
    console.error(value);
    await new Promise(resolve => setTimeout(resolve, 1000));
    return value;
  }`);
  // A 1 ms shared deadline would fail during setup instead of reaching work-checked.
  const result = runTry(fixture, [spec, "--timeout-ms", "1", "--input-file", "sample.json"]);
  tryFailed(result, fixture, "timeout");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /work-checked did not finish \(ETIMEDOUT\)/);
});

test("try cancels its active worker when only the wrapper is interrupted", async (t) => {
  const { app, tmp, log, note } = tryApp(t);
  writeFileSync(join(app, "sample.json"), '"synthetic-input"');
  writeFileSync(join(app, "src/report.ts"), note + `
export async function buildReport(value: string) {
  note();
  console.error(value);
  await new Promise(resolve => setTimeout(resolve, 4000));
  return value;
}`);
  const child = spawn(process.execPath, [join(root, "gh-first-worker"), "try", spec,
    "--timeout-ms", "6000", "--input-file", "sample.json"], {
    cwd: app, env: { ...env, TMPDIR: tmp }, stdio: ["ignore", "pipe", "pipe"],
  });
  const closed = once(child, "close");
  let out = "", err = "";
  child.stdout.setEncoding("utf8").on("data", data => { out += data; });
  child.stderr.setEncoding("utf8").on("data", data => { err += data; });
  const deadline = Date.now() + 8000;
  while (!existsSync(log) && Date.now() < deadline && child.exitCode === null) {
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.ok(existsSync(log), "worker never started");
  child.kill("SIGINT");
  assert.deepEqual(await closed, [1, null]);
  assert.equal(out, "");
  assert.match(err, /work-checked did not finish \(cancelled\)/);
  assert.doesNotMatch(err, /synthetic-/);
  assert.deepEqual(readdirSync(tmp), []);
});

test("try --input-file refuses an unusable sample without running code or falling back to valid stdin", (t) => {
  const fixture = tryApp(t);
  const { app, log, note } = fixture;
  writeFileSync(join(app, "src/report.ts"), note + "note(); export function buildReport() { return 1; }");
  writeFileSync(join(app, "bad.json"), "synthetic-invalid");
  writeFileSync(join(app, "empty.json"), "");
  writeFileSync(join(app, "big.json"), JSON.stringify("x".repeat(262_143)));
  symlinkSync("sample.json", join(app, "link.json"));
  for (const file of ["missing.json", "src", "link.json", "bad.json", "empty.json", "big.json"]) {
    const result = runTry(fixture, [spec, "--input-file", file]);
    tryFailed(result, fixture, file);
    assert.equal(existsSync(log), false, file);
  }
});

test("try rejects bad arguments without starting a child", (t) => {
  const fixture = tryApp(t);
  writeFileSync(join(fixture.app, "src/report.ts"), "export function buildReport() { return 1; }\n");
  const extension = stubExtension(t, `import { writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(fixture.log)}, "CHILD STARTED");`);
  for (const args of [
    [spec, "--timeout-ms"], [spec, "--timeout-ms", "5000", "--timeout-ms", "6000"],
    [spec, "--timeout-ms", "5000", "--input-file"], [spec, "--timeout-ms", "5000", "--input-file", "../bad"],
    [spec, "--input-file", "sample.json", "--timeout-ms", "5000"], [spec, "--timeout-seconds", "120"],
    ...["", "0", "-1", "+1", "01", "1.5", "1e3", "5\n", "3600001", "synthetic-secret"]
      .map((value) => [spec, "--timeout-ms", value]),
    [spec, "--input-file"], [spec, "--input-file", ""], [spec, "--input-file", "../outside.json"],
    [spec, "--input-file", "/sample.json"], [spec, "--input-file", "--wait"],
    [spec, "--input-file", "sample.json", "--input-file", "sample.json"],
    [], [""], [spec, spec], [spec, "--json"], [spec + "\n"], ["src/report.ts#buildReport"],
    [join(fixture.app, "src/report.ts#buildReport")], ["./src/report.ts"], ["./src/report.ts#"],
    ["./src/report.ts#build-report"], ["./src/report.mjs#buildReport"], ["./src/synthetic-secret.js#buildReport"],
  ]) {
    const label = JSON.stringify(args);
    const result = runTry(fixture, args, { extension });
    tryFailed(result, fixture, label);
    assert.equal(result.status, 2, label);
    assert.match(result.stderr, /^Unsupported arguments\.\n\nUsage:/, label);
    assert.equal(existsSync(fixture.log), false, label);
  }
});

test("try rejects unsafe source paths without running them", (t) => {
  const fixture = tryApp(t);
  const { app, parent, log } = fixture;
  const source = fixture.note + "note();\nexport function buildReport() { return 1; }\n";
  writeFileSync(join(app, "src/report.ts"), source);
  writeFileSync(join(parent, "outside.ts"), source);
  writeFileSync(join(app, "src/large.ts"), `${source}//${"x".repeat(262_144)}\n`);
  symlinkSync("report.ts", join(app, "src/link.ts"));
  symlinkSync("src", join(app, "linked"));
  mkdirSync(join(app, "src/folder.ts"));
  // Node cannot create a FIFO itself.
  succeeded(exec("mkfifo", [join(app, "src/fifo.ts")], app));
  for (const path of [
    "./../outside.ts", "./src/../src/report.ts", "./src/link.ts", "./linked/report.ts",
    "./src/folder.ts", "./src/fifo.ts", "./src/missing.ts", "./src/large.ts",
  ]) {
    tryFailed(runTry(fixture, [`${path}#buildReport`]), fixture, path);
    assert.equal(existsSync(log), false, path);
  }
  // Prove that the same source runs from an ordinary path.
  succeeded(runTry(fixture, [spec]));
  assert.ok(existsSync(log));
});

test("try directs relative imports to an in-app review without running either file", t => {
  const fixture = tryApp(t);
  const entry = join(fixture.app, "src/report.mts");
  const report = ext => `import { rate } from "./synthetic-rate.${ext}";
export function buildReport(input: {units: number}) { return input.units * rate; }`;
  writeFileSync(entry, report("ts"));
  writeFileSync(join(fixture.app, "src/synthetic-rate.ts"), fixture.note + "note(); export const rate = 7;");
  const target = "./src/report.mts#buildReport";
  const input = '{"units":13}';
  const failure = runTry(fixture, [target], { input });
  tryFailed(failure, fixture, "relative import");
  assert.match(failure.stderr, /gh first-worker try-app/);
  assert.match(failure.stderr, /commonjs.*\.mts.*helpers/);
  assert.doesNotMatch(failure.stderr, /--run-trusted/);
  const trial = (...options) => run(fixture.app, ["try-app", target, ...options], root, input);
  assert.equal(JSON.parse(succeeded(trial())).mode, "review");
  assert.equal(existsSync(fixture.log), false);

  writeFileSync(entry, report("mts"));
  writeFileSync(join(fixture.app, "src/synthetic-rate.mts"), "export const rate: number = 7;");
  const before = snapshot(fixture.app);
  assert.equal(JSON.parse(succeeded(trial())).mode, "review");
  assert.equal(JSON.parse(succeeded(trial("--run-trusted"))).result, 91);
  assert.deepEqual(snapshot(fixture.app), before);
});

test("try rejects static imports, export errors and bad syntax without running the source", (t) => {
  for (const source of [
    'import "node:path";\nexport function buildReport() { return 1; }\n',
    "export function other() { return 1; }\n",
    'export function buildReport( { return "synthetic-source"; }\n',
  ]) {
    const fixture = tryApp(t);
    writeFileSync(join(fixture.app, "src/report.ts"), `${fixture.note}note();\n${source}`);
    const failure = runTry(fixture, [spec]);
    tryFailed(failure, fixture, source);
    assert.doesNotMatch(failure.stderr, /try-app/);
    assert.equal(existsSync(fixture.log), false, source);
  }
});

test("try rejects empty, malformed or large input without running the source", (t) => {
  const fixture = tryApp(t);
  writeFileSync(join(fixture.app, "src/report.ts"),
    fixture.note + "note();\nexport function buildReport() { return 1; }\n");
  for (const [label, input] of Object.entries({
    empty: "",
    blank: " \n",
    malformed: '{"secret": synthetic-secret}\n',
    twoValues: '{"secret":"synthetic-secret"} {}\n',
    // Valid JSON, one byte over 256 KiB.
    large: JSON.stringify("synthetic-".padEnd(262_143, "x")),
  })) {
    tryFailed(runTry(fixture, [spec], { input }), fixture, label);
    assert.equal(existsSync(fixture.log), false, label);
  }
});

test("try reports a failed calculation without its input, logs or errors", (t) => {
  for (const source of [
    `export async function buildReport(sample: { secret: string }) {
  note();
  console.log(sample.secret);
  console.error(sample.secret);
  throw new Error(sample.secret);
}
`,
    'note();\nthrow new Error("synthetic-top-level");\nexport function buildReport() { return 1; }\n',
    'note();\nexport const buildReport = "synthetic-value";\n',
    "export function buildReport() { note(); return 1n; }\n",
    // Exit 0 without finishing the job.
    "export function buildReport() { note(); process.exit(0); }\n",
  ]) {
    const fixture = tryApp(t);
    writeFileSync(join(fixture.app, "src/report.ts"), fixture.note + source);
    tryFailed(runTry(fixture, [spec]), fixture, source);
    // Prove that the planted code caused the failure.
    assert.ok(existsSync(fixture.log), source);
  }
});

test("try refuses a TMPDIR inside the project", (t) => {
  const fixture = tryApp(t);
  const tmp = join(fixture.app, "private tmp");
  mkdirSync(tmp);
  writeFileSync(join(fixture.app, "src/report.ts"),
    fixture.note + "note();\nexport function buildReport() { return 1; }\n");
  const result = runTry({ ...fixture, tmp }, [spec]);
  tryFailed(result, fixture, "TMPDIR");
  assert.match(result.stderr, /TMPDIR/);
  assert.equal(existsSync(fixture.log), false);
});

test("a quoted App Router path keeps the same report through review, setup and a lost reply", t => {
  const app = temp(t);
  const path = "src/app/(dashboard)/[id]/report.mts";
  const entry = "./" + path + "#buildReport";
  const source = "export function buildReport(minutes: number[]) { return { hours: minutes.reduce((a,b) => a+b, 0) / 60 }; }\n";
  const input = "[30,45,75]\n";
  writeFileSync(join(app, "package.json"), '{"type":"commonjs"}');
  mkdirSync(dirname(join(app, path)), { recursive: true });
  writeFileSync(join(app, path), source);
  const before = snapshot(app);
  succeeded(run(app, ["check", entry]));
  const review = JSON.parse(succeeded(run(app, ["try-app", entry], root, input)));
  assert.equal(review.mode, "review");
  assert.equal(review.entrySha256, hash("sha256", source));
  assert.deepEqual(snapshot(app), before);
  const temporary = temp(t);
  for (const args of [["try", entry], ["try-app", entry, "--run-trusted"]]) {
    const result = spawnSync(process.execPath, [join(root, "gh-first-worker"), ...args], {
      cwd: app, env: { ...env, TMPDIR: temporary }, input, encoding: "utf8", timeout: 60_000,
    });
    assert.deepEqual(JSON.parse(succeeded(result)).result, { hours: 2.5 });
    assert.deepEqual(snapshot(app), before);
    assert.deepEqual(readdirSync(temporary), []);
  }

  succeeded(run(app, ["init", entry]));
  const job = JSON.parse(readFileSync(join(app, "first-job/job.json"), "utf8"));
  assert.deepEqual(job, { spec: entry, sha256: review.entrySha256 });
  const worker = (command, ...args) =>
    JSON.parse(succeeded(exec(process.execPath, ["first-job/worker.mjs", command, ...args], app, input)));
  assert.equal(worker("check-module").status, "loaded");
  worker("request", "report-1"); // Ignore the receipt. Reopen in a fresh process.
  assert.equal(worker("confirm", "report-1").status, "pending");
  assert.equal(worker("work-checked", "report-1").status, "succeeded");
  assert.deepEqual(worker("result-checked", "report-1"), { hours: 2.5 });
});

test("an unsupported route segment cannot create a worker even if the file exists", t => {
  const app = temp(t);
  for (const segment of ["[...id]", "[[...id]]", "(.)other", "()", "[a b]"]) {
    const directory = join(app, "src", segment);
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "report.mts"), "export function buildReport() { return 1; }");
    const entry = "./src/" + segment + "/report.mts#buildReport";
    const before = snapshot(app);
    assert.equal(run(app, ["try-app", entry], root, "[]").status, 2);
    const result = run(app, ["init", entry]);
    assert.equal(result.status, 1, result.stderr);
    assert.deepEqual(snapshot(app), before);
  }
});
