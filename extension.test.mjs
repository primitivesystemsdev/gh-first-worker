// Run from the repo root with node --test extension.test.mjs.
// Needs vendor/first-worker and an executable gh-first-worker. Uses no network.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { test } from "node:test";

const root = import.meta.dirname;
const spec = "./src/report.ts#buildReport";
const vendorEntry = "vendor/first-worker/examples/first-worker.mjs";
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

function run(cwd, args, extension = root) {
  return exec(process.execPath, [join(extension, "gh-first-worker"), ...args], cwd);
}

function succeeded(result) {
  assert.equal(result.status, 0, String(result.error ?? result.stderr));
  return result.stdout;
}

// Pair the real wrapper with a small vendored entry that the test controls.
function stubExtension(t, source) {
  const directory = temp(t);
  cpSync(join(root, "gh-first-worker"), join(directory, "gh-first-worker"));
  mkdirSync(dirname(join(directory, vendorEntry)), { recursive: true });
  if (source !== undefined) writeFileSync(join(directory, vendorEntry), source);
  return directory;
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
      "gh first-worker invoice", "gh first-worker forecast", `gh first-worker init ${spec}`,
      "invoice-worker/first-job/", "forecast-worker/first-job/", "first-job/state/",
      "24.24+", "26.15.1+", "does not start work",
      "gh first-worker check [./src/job.ts#report]", "does not evaluate", "does not prove",
    ]) assert.ok(output.includes(text), text);
    assert.doesNotMatch(output, /CHILD STARTED/);
  }
  for (const args of [
    [""], ["-h"], ["--help", "invoice"], ["--init"], ["--json"], ["--run-free-sample"],
    ["invoice", "--run-free-sample"], ["invoice", "--separate-state"], ["invoice", "forecast"],
    ["forecast", "--separate-state"], ["init"], ["init", "--run-free-sample"], ["init", "--from", spec],
    ["init", "--separate-state", spec], ["init", spec, "--run-free-sample"], ["init", spec, "--name", "v2"],
    ["init", spec, "--separate-state", "--separate-state"],
    ["init", "./src/report.ts"], ["init", "./src/report.js#buildReport"], ["init", "/src/report.ts#buildReport"],
    ["--check-entry"], ["--check-entry", spec], ["check\n"], ["check", ""], ["check", "--help"],
    ["check", "--check-entry"], ["check", "--separate-state"], ["check", spec + "\n"], ["check", spec, spec],
    ["check", spec, "--json"], ["check", spec, ""], ["check", "./src/report.ts"], ["check", "./src/report.ts#"],
    ["check", "./src/report.mjs#buildReport"], ["check", "src/report.ts#buildReport"],
    ["check", "/src/report.ts#buildReport"],
  ]) {
    const result = run(cwd, args, extension);
    assert.equal(result.status, 2, JSON.stringify(args));
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /^Unsupported arguments\.\n\nUsage:/);
  }
  assert.deepEqual(readdirSync(cwd), []);
});

test("passes only the allowed arguments, with cwd and an empty environment", (t) => {
  const extension = stubExtension(t, `console.log(JSON.stringify({
    args: process.argv.slice(2), cwd: process.cwd(), env: Object.keys(process.env),
  }));`);
  const cwd = temp(t);
  for (const [args, expected] of [
    [["invoice"], ["--init", "--example"]],
    [["forecast"], ["--init", "--forecast"]],
    [["init", spec], ["--init", "--from", spec]],
    [["init", spec, "--separate-state"], ["--init", "--from", spec, "--separate-state"]],
    [["check"], ["--check-entry"]],
    [["check", spec], ["--check-entry", spec]],
    [["check", "./src/job.mts#report"], ["--check-entry", "./src/job.mts#report"]],
  ]) {
    const child = JSON.parse(succeeded(run(cwd, args, extension)));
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
    [["invoice"], "invoice-worker"], [["forecast"], "forecast-worker"],
    [["init", spec], "first-job"], [["init", spec, "--separate-state"], "first-job"],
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
  const answer = worker("result-checked");
  assert.match(answer, /"count":\s*3\b/);
  assert.match(answer, /"total":\s*250\b/);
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
    for (const file of ["job.json", "worker.mjs"]) assert.ok(existsSync(join(app, "first-job", file)), file);
    assert.equal(readFileSync(join(app, "src/report.ts"), "utf8"), source);
    if (flags.length) assert.deepEqual(readdirSync(join(app, "first-job/state")), [".gitignore"]);
    else assert.equal(existsSync(join(app, "first-job/state")), false);
    // Prove that loading this module would have left a marker.
    assert.notEqual(exec(process.execPath, ["src/report.ts"], app).status, 0);
    assert.ok(existsSync(join(app, "imported")));
  }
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
