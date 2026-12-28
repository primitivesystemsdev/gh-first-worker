// A sibling of first-job/ resolves the same app imports without opening its queue.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { hash } from "node:crypto";
import { copyFileSync, lstatSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describeJob } from "./function-worker.mjs";

const execute = promisify(execFile);
const limit = 262144;
const signals = ["SIGINT", "SIGTERM", "SIGHUP"];

async function sample() {
  assert(!process.stdin.isTTY);
  const chunks = [];
  let bytes = 0;
  const timer = setTimeout(() => process.stdin.destroy(new Error("Input timeout")), 30_000);
  try {
    for await (const chunk of process.stdin) {
      bytes += chunk.length;
      assert(bytes <= limit);
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  } finally {
    clearTimeout(timer);
  }
}

export async function tryFunction(spec, trusted, timeoutMs, timing = false) {
  let dir, child, output, input;
  let cancelled = false;
  const cancel = () => {
    cancelled = true;
    process.stdin.destroy();
    child?.kill("SIGKILL");
  };
  // Only the direct child can run the report. Never pass a second timeout
  // to work-checked, which would start another process to supervise the job.
  async function run(args, timeout = 30_000) {
    assert(!cancelled);
    const task = execute(process.execPath, args, {
      cwd: dir, env: {}, timeout, killSignal: "SIGKILL", maxBuffer: limit + 1,
    });
    child = task.child;
    child.stdin.on("error", () => {}); // Early exit is reported by the process.
    child.stdin.end(input);
    const { stdout, stderr } = await task;
    child = undefined;
    assert(!cancelled && !stderr);
    return JSON.parse(stdout);
  }

  let problem = "Use ./path/to/report.ts#buildReport and a regular entry up to 256 KiB. Avoid symbolic links.";
  for (const signal of signals) process.on(signal, cancel);
  try {
    const [file] = spec.split("#");
    assert(file.startsWith("./") && !file.split("/").includes("..") && lstatSync(file).size <= limit);
    const job = describeJob(process.cwd(), spec);
    problem = "Pipe one synthetic JSON value up to 256 KiB. Use --check-input to diagnose it.";
    input = await sample();
    const checked = await run([fileURLToPath(new URL("./first-worker.mjs", import.meta.url)), "--check-input"]);
    assert(checked.ok && checked.fileBytes === input.length);
    if (!trusted) {
      console.error("Entry digest only. No app code ran. Types, imports and the export were not checked. " +
        "Review the function and its imports before adding --run-trusted. Use only pure code and synthetic input.");
      console.log(JSON.stringify({ mode: "review", entrySha256: job.sha256, inputBytes: input.length, timeoutMs }));
      return;
    }

    console.error("Trusted code only. Your function and imports run with your permissions. This trial prints the result and discards its queue.");
    problem = "Could not create a private trial in this app. Check the folder and available space.";
    dir = mkdtempSync(join(process.cwd(), ".first-worker-try-"));
    copyFileSync(new URL("./function-worker.mjs", import.meta.url), join(dir, "worker.mjs"));
    copyFileSync(new URL("./check-job-input.mjs", import.meta.url), join(dir, "check-job-input.mjs"));
    if (timing) job.trialTiming = true;
    writeFileSync(join(dir, "job.json"), JSON.stringify(job), { flag: "wx", mode: 0o600 });

    const id = "try-1";
    const worker = action => run(["worker.mjs", action, id]);
    problem = "Could not save and confirm the temporary request. Check the entry and input.";
    await worker("request"); // Recover from a separate process without relying on this reply.
    assert.deepEqual(await worker("confirm"), { id, status: "pending" });
    problem = "The temporary calculation failed. Check the export, imports, input and unexpected output.";
    // Node can load an ESM .ts entry with no package type. Suppress only
    // that advisory so an otherwise valid result passes the stderr check.
    const pickup = await run([
      "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "worker.mjs", "work-checked", id,
    ], timeoutMs);
    problem = "Could not verify the temporary result.";
    const receipt = await worker("confirm");
    const result = await worker("result-checked");
    const json = JSON.stringify(result);
    assert.deepEqual(receipt, {
      id, status: "succeeded", bytes: Buffer.byteLength(json), sha256: hash("sha256", json),
    });
    const queue = await run(["worker.mjs", "summary"]);
    assert.deepEqual(queue, { pending: 0, completed: 1 });
    output = { mode: "temporary", id, before: "pending", after: receipt.status, result, queue };
    if (timing) {
      const { calculationMs, ...proof } = pickup;
      assert.deepEqual(proof, receipt);
      assert(Number.isFinite(calculationMs) && calculationMs >= 0);
      output.calculationMs = calculationMs;
    }
  } catch (error) {
    // Never forward app errors, child output, input bytes or local paths.
    if (cancelled) problem = "Temporary trial cancelled.";
    else if (error.killed) problem = "A temporary trial step timed out. Check the calculation and --timeout-ms.";
    console.error(problem);
    process.exitCode = 1;
  } finally {
    for (const signal of signals) process.off(signal, cancel);
    if (dir) {
      try {
        rmSync(dir, { recursive: true });
      } catch {
        console.error("Could not remove the temporary .first-worker-try- directory. Check this app before continuing.");
        process.exitCode = 1;
      }
    }
  }
  if (!process.exitCode) console.log(JSON.stringify(output));
}
