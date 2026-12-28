// Local exercise only. In an app, derive the owner from the signed-in session.
import { readFileSync } from "node:fs";
import { parseJobInput, workerRuntimeError } from "../check-job-input.mjs";
import * as queue from "./queue.mjs";

async function readInput() {
  if (process.stdin.isTTY) throw new Error();
  const bytes = Buffer.alloc(64 * 1024);
  let size = 0;
  for await (const chunk of process.stdin) {
    if (size + chunk.length > bytes.length) throw new Error();
    size += chunk.copy(bytes, size);
  }
  return parseJobInput(bytes.subarray(0, size));
}

function invalid(message) {
  console.error(message);
  process.exitCode = 2;
}

async function main() {
  const runtime = workerRuntimeError();
  if (runtime) return invalid(runtime);
  const [command, id, owner] = process.argv.slice(2);
  const { submit, confirm, status } = queue;
  const actions = { submit, confirm, status };
  if (process.argv.length !== 5 || !Object.hasOwn(actions, command) ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id) || !["alice", "bob"].includes(owner)) {
    return invalid("Usage: node demo.mjs submit|confirm ID alice|bob < input.json\n       node demo.mjs status ID alice|bob");
  }

  const job = { id, owner };
  if (command !== "status") {
    try {
      job.input = await readInput();
    } catch {
      return invalid("Redirect one valid UTF-8 JSON value of at most 64 KiB into the command.");
    }
  }

  const { schema } = JSON.parse(readFileSync(new URL("./job.json", import.meta.url), "utf8"));
  if (!queue.reportSchema || queue.reportSchema !== schema) {
    return invalid("Report queue changed. Restore the original worker files together before checking the request.");
  }
  const { pool } = await import("./pool.mjs");
  let reply;
  try {
    pool.on("error", () => console.error("An idle database connection closed."));
    reply = await actions[command](pool, job);
  } finally {
    await pool.end();
  }
  console.log(JSON.stringify(reply));
  if (reply.status === "conflict") process.exitCode = 3;
  else if (reply.status === "missing") process.exitCode = 4;
  else if (reply.status !== "pending" && reply.status !== "succeeded") process.exitCode = 1;
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    if (error?.code === "INVALID_JOB") {
      invalid("Check the JSON nesting and use safe integers.");
    } else {
      console.error("Check pg, PGHOST, PGDATABASE and the local PostgreSQL 17 demo schema.");
      console.error("If a save may have succeeded, use confirm with the original ID, owner and input.");
      process.exitCode = 1;
    }
  }
}
