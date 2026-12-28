import assert from "node:assert/strict";
import { hash } from "node:crypto";
import { closeSync, constants, fstatSync, mkdirSync, openSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = "postgres-worker";
const asset = name => readFileSync(new URL(name, import.meta.url));
const text = name => asset(name).toString("utf8");

// Read just one regular file. Setup never imports the application or connects to pg.
function readModule(spec) {
  const match = /^\.\/((?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)*\.mts)#([a-zA-Z_$][\w$]*)$/.exec(spec);
  if (!match) throw new Error("Expected ./path/to/report.mts#exportName");
  const [, path, exportName] = match;
  assert.equal(realpathSync(path), resolve(path));
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = fstatSync(fd);
    assert.ok(info.isFile() && info.size > 0 && info.size <= 256 * 1024);
    const source = readFileSync(fd);
    assert.equal(source.length, info.size);
    assert.ok(!source.includes(0));
    new TextDecoder("utf-8", { fatal: true }).decode(source);
    return { source, exportName };
  } finally {
    closeSync(fd);
  }
}

export function installReport(spec) {
  const { source, exportName } = readModule(spec);
  const sha256 = hash("sha256", source);
  // Existing month-end workers must never claim these jobs. A changed module
  // or export also needs its own queue. Save this snapshot to recover old IDs.
  const tag = hash("sha256", `v1:${sha256}:${exportName}`).slice(0, 32);
  const schema = "primitive_app_" + tag;
  const queue = text("../postgres-worker/queue.mjs");
  const sql = text("../postgres-worker/schema.sql");
  const service = text("../postgres-service/service.mjs");
  assert.ok(queue.includes("primitive_reports.jobs") && sql.includes("CREATE SCHEMA primitive_reports;"));
  assert.ok(service.includes('import("./report.mts")'));
  const manifest = {
    name: "primitive-app-report",
    private: true,
    engines: { node: ">=24.24.0 <25 || >=26.15.1 <27" },
    dependencies: { pg: "8.23.1" },
  };
  const files = [
    ["LICENSE", asset("../../LICENSE")],
    ["README.md", asset("README.md")],
    ["package.json", JSON.stringify(manifest, null, 2) + "\n"],
    ["check-job-input.mjs", asset("../check-job-input.mjs")],
    ["server/queue.d.mts", text("../postgres-worker/queue.d.mts") + "\nexport const reportSchema: string;\n"],
    ["server/queue.mjs", queue.replaceAll("primitive_reports", schema) +
      "\nexport const reportSchema = " + JSON.stringify(schema) + ";\n"],
    ["server/schema.sql", sql.replaceAll("primitive_reports", schema)],
    ["server/service.mjs", service.replace('import("./report.mts")', 'import("./report.mjs")')],
    ["server/job.json", JSON.stringify({ exportName, sha256, schema }, null, 2) + "\n"],
    ["server/query.mts", source],
    ...["read.mjs", "report.mjs", "pool.mjs", "demo.mjs"].map(name => ["server/" + name, asset(name)]),
  ];

  mkdirSync(root, { mode: 0o700 });
  mkdirSync(join(root, "server"), { mode: 0o700 });
  for (const [name, data] of files) writeFileSync(join(root, name), data, { flag: "wx", mode: 0o600 });
  console.log(`Created postgres-worker for ${exportName}. No report code ran or database connection opened.
Keep server/job.json, server/query.mts and the queue together. Schema: ${schema}
Read postgres-worker/README.md. After reviewing the copied code, check the export:

  node postgres-worker/server/report.mjs

This imports your module with your permissions. It does not call the function.
For a lost reply use confirm with the original worker, owner, ID and input.`);
}
