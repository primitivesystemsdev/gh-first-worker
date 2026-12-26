// Run one command per process. Only point this demo at a fresh local database.
import { Pool } from "pg";
import { confirm, status, submit, workLongReport, workOne } from "./queue.mjs";
import { buildClosedMonth, buildReport } from "./report.mts";

const command = process.argv[2];
const host = process.env.PGHOST;
if (process.argv.length !== 3 || !["submit", "confirm", "work", "work-closed-month", "status"].includes(command)) {
  console.error("Usage: node demo.mjs submit|confirm|work|work-closed-month|status");
  process.exit(2);
}
if (process.env.PGDATABASE !== "primitive_worker_demo" ||
    !(host?.startsWith("/") || host === "127.0.0.1" || host === "::1")) {
  console.error("Set PGDATABASE=primitive_worker_demo and PGHOST to your local socket directory or loopback IP.");
  process.exit(2);
}

const closedMonth = command === "work-closed-month";
const pool = new Pool({
  max: closedMonth ? 2 : 1,
  connectionTimeoutMillis: 5000,
  ...(closedMonth && { statement_timeout: 50000, query_timeout: 55000 }),
});
pool.on("error", () => console.error("An idle database connection closed."));
const job = { owner: "demo-alice", id: "november", input: { month: "2026-11" } };

try {
  const work = closedMonth ? workLongReport : workOne;
  const build = closedMonth ? buildClosedMonth : buildReport;
  const reply = closedMonth || command === "work"
    ? await work(pool, (input, key) => build(pool, input, key))
    : await ({ submit, confirm, status })[command](pool, job);
  console.log(JSON.stringify(reply));
} catch {
  console.error("Check the database and schema. If a save lost its reply, run confirm before doing anything else.");
  process.exitCode = 1;
} finally {
  await pool.end();
}
