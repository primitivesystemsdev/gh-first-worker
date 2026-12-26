// Run one command per process. Only point this demo at a fresh local database.
import { Pool } from "pg";
import { confirm, status, submit, workOne } from "./queue.mjs";
import { buildReport } from "./report.mts";

const command = process.argv[2];
const host = process.env.PGHOST;
if (process.argv.length !== 3 || !["submit", "confirm", "work", "status"].includes(command)) {
  console.error("Usage: node demo.mjs submit|confirm|work|status");
  process.exit(2);
}
if (process.env.PGDATABASE !== "primitive_worker_demo" ||
    !(host?.startsWith("/") || host === "127.0.0.1" || host === "::1")) {
  console.error("Set PGDATABASE=primitive_worker_demo and PGHOST to your local socket directory or loopback IP.");
  process.exit(2);
}

const pool = new Pool({ max: 1, connectionTimeoutMillis: 5000 });
const job = { owner: "demo-alice", id: "november", input: { month: "2026-11" } };

try {
  const reply = command === "work"
    ? await workOne(pool, (input, key) => buildReport(pool, input, key))
    : await ({ submit, confirm, status })[command](pool, job);
  console.log(JSON.stringify(reply));
} catch {
  console.error("Check the database and schema. If a save lost its reply, run confirm before doing anything else.");
  process.exitCode = 1;
} finally {
  await pool.end();
}
