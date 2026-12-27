// Generated beside client.mjs by --init --from. Use macOS or Linux.
// Saves or checks the exact text from a finished job. Never submits or runs a job.
import { hash, randomUUID } from "node:crypto";
import {
  closeSync, constants, fstatSync, fsyncSync, linkSync, openSync, readSync, unlinkSync, writeFileSync,
} from "node:fs";
import { basename } from "node:path";

const maxBytes = 262144; // Same input limit as client.mjs.
const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const outputPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,123}\.(csv|txt)$/;
const folder = basename(import.meta.dirname);
const directory = /^first-job(?:-[a-z0-9][a-z0-9-]{0,31})?$/.test(folder) ? folder : "WORKER_DIRECTORY";
const usage = `Usage: node ${directory}/save-text.mjs ID INPUT.json OUTPUT.csv

Run from the trusted app root with the original ID and input file.
To check an existing file without writing, use:
  node ${directory}/save-text.mjs --check ID INPUT.json OUTPUT.csv

Save to a new .csv or .txt filename in this directory. Leave out paths. Start with
a letter or digit. Use only letters, digits, dots, underscores and hyphens.`;

// Messages that are safe to print. Other errors can contain paths or data.
class Failure extends Error {}

function readRegular(path, limit, kind) {
  const data = Buffer.alloc(limit + 1); // The extra byte detects an oversized file.
  let length = 0;
  try {
    // Do not follow a symlink, or wait for a writer if this is a named pipe.
    const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      if (!fstatSync(fd).isFile()) throw new Error("Not a regular file");
      while (length < data.length) {
        const count = readSync(fd, data, length, data.length - length, null);
        if (count === 0) break;
        length += count;
      }
    } finally {
      closeSync(fd);
    }
  } catch {
    throw new Failure(`Cannot read the ${kind}. Use the original regular file, not a symlink.`);
  }
  return data.subarray(0, length);
}

function readInput(path) {
  const data = readRegular(path, maxBytes, "input");
  if (data.length === 0 || data.length > maxBytes) {
    throw new Failure(`The input must be 1 to ${maxBytes} bytes. Use the original file.`);
  }
  return data;
}

async function readText(id, input) {
  let client;
  try {
    client = await import("./client.mjs");
  } catch {
    throw new Failure("Cannot load client.mjs. Keep this file in the generated directory and use a Node version the worker supports.");
  }

  const confirmed = await client.readJobStatusChecked(id, input);
  if (!confirmed.ok) {
    throw new Failure(confirmed.outcome === "conflict"
      ? "This ID has different input bytes or a different job definition. Use the original input and worker."
      : "Cannot confirm this request. Check the ID and use the original worker and queue. Do not submit it again to check.");
  }
  if (confirmed.receipt.status !== "succeeded") {
    throw new Failure("This job is pending. Wait for the worker to finish it, then try again.");
  }

  const result = await client.readJobResult(confirmed.receipt);
  if (!result.ok) {
    throw new Failure("Cannot verify the saved result. Check the original worker and queue, then try again.");
  }
  if (typeof result.value !== "string") {
    throw new Failure("The saved result is not a string. Use result-checked to read it as JSON.");
  }
  // UTF-8 encoding would silently replace an unpaired surrogate.
  if (!result.value.isWellFormed()) {
    throw new Failure("The saved string has invalid Unicode and cannot be saved exactly. Fix the function and use a new job.");
  }
  return Buffer.from(result.value);
}

function saveNew(data, output) {
  try {
    const temp = `.save-text-${randomUUID()}.tmp`;
    const fd = openSync(temp, "wx", 0o600);
    try {
      try {
        writeFileSync(fd, data);
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      // The complete file appears in one step. Unlike rename, link never replaces a file.
      linkSync(temp, output);
    } finally {
      try {
        unlinkSync(temp);
      } catch {
        console.error("Could not remove a private .save-text-*.tmp file. Delete it once no save is running.");
      }
    }
  } catch (error) {
    throw new Failure(error.code === "EEXIST"
      ? "That output name already exists and was not changed. Use --check to compare it or save under a new name."
      : "Could not save the file. Check free space, write access and hard link support in this directory.");
  }
}

const args = process.argv.slice(2);
const check = args[0] === "--check";
if (check) args.shift();
const [id, inputPath, output] = args;
if (args.length !== 3 || args.includes("--check") || !idPattern.test(id) || !outputPattern.test(output)) {
  console.error(usage);
  process.exitCode = 2;
} else {
  // Success is printed only after the file is in place.
  process.stdout.on("error", () => {
    console.error(check
      ? "The check receipt could not be printed. Run the same check again."
      : "The file was saved. Use --check with the same arguments to recover the receipt.");
    process.exitCode = 1;
  });
  try {
    if (process.platform !== "darwin" && process.platform !== "linux") {
      throw new Failure("Saving or checking a result requires macOS or Linux.");
    }
    const data = await readText(id, readInput(inputPath));
    if (check) {
      if (!readRegular(output, data.length, "output").equals(data)) {
        throw new Failure("The file does not match the saved result. Nothing was changed.");
      }
    } else {
      saveNew(data, output);
    }
    // These describe the saved file. The job receipt covers the quoted JSON instead.
    const status = check ? "verified" : "saved";
    const receipt = { status, file: output, bytes: data.length, sha256: hash("sha256", data) };
    process.stdout.write(JSON.stringify(receipt) + "\n");
  } catch (error) {
    console.error(error instanceof Failure
      ? error.message
      : "Unexpected error. Check the generated worker directory and try again.");
    process.exitCode = 1;
  }
}
