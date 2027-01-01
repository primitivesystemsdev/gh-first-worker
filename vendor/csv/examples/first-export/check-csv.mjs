// Run from the original, private first-export directory. This file also
// works by itself outside the project. It never loads the local worker.
import { isUtf8 } from "node:buffer";
import { hash } from "node:crypto";
import { closeSync, constants, lstatSync, openSync, readSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const file = "first-export.sqlite";
const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const usage = `Usage: node check-csv.mjs ID YYYY-MM
       primitive-first-worker --check-csv ID YYYY-MM

Stop writers first. Use the original directory, ID and month. This checks one
request and prints only its status. It cannot tell whether a worker is active.`;

// Only these messages may reach stderr. SQLite errors can contain private data.
class Failure extends Error {}

function checkFile() {
  const entry = (name) => lstatSync(name, { throwIfNoEntry: false });
  if (["-journal", "-wal", "-shm"].some((suffix) => entry(file + suffix))) {
    throw new Failure("Found SQLite companion files. Keep them together and check for writers or an incomplete restore.");
  }
  if (!entry(file)?.isFile()) {
    throw new Failure("Check the original directory for a regular first-export.sqlite file.");
  }

  // Even a read-only SQLite connection can create -wal and -shm. Check the
  // read/write versions at bytes 18 and 19 before opening the starter queue.
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const versions = Buffer.alloc(2);
    if (readSync(fd, versions, 0, 2, 18) !== 2 || versions[0] !== 1 || versions[1] !== 1) {
      throw new Failure("Expected the starter's default SQLite format. Stop on a damaged file or a WAL database.");
    }
  } finally {
    closeSync(fd);
  }
}

function statusOf(id, month) {
  checkFile();
  const db = new DatabaseSync(file, { readOnly: true, timeout: 1_000 });
  try {
    // One snapshot. Even a duplicate under a different month makes the ID ambiguous.
    const matches = db.prepare(`
      SELECT month = :month COLLATE BINARY AS sameMonth,
        rows IS NULL AND bytes IS NULL AND sha256 IS NULL AND csv IS NULL AS pending,
        rows, bytes, sha256,
        CASE WHEN month = :month AND typeof(csv) = 'text'
             AND octet_length(csv) = bytes AND octet_length(sha256) = 64
          THEN CAST(csv AS BLOB) END AS csv
      FROM exports WHERE id = :id COLLATE BINARY LIMIT 2
    `).all({ id, month });
    if (matches.length !== 1) throw new Failure("Expected one request. Check the original directory and ID.");
    if (!matches[0].sameMonth) throw new Failure("The month does not match this saved request.");
    if (matches[0].pending) return "pending";
    const { rows, bytes, sha256, csv } = matches[0];
    if (!Number.isSafeInteger(rows) || rows < 0 || !csv?.length ||
        bytes !== csv.length || !isUtf8(csv) || sha256 !== hash("sha256", csv)) {
      throw new Failure("Incomplete or inconsistent CSV. Keep the original files and check the backup.");
    }
    return "succeeded";
  } finally {
    db.close();
  }
}

export function runCheckCsv(args) {
  const [id, month] = args;
  if (args.length !== 2 || !idPattern.test(id) || !monthPattern.test(month)) {
    console.error(usage);
    return 2;
  }
  try {
    const status = statusOf(id, month);
    process.stdout.once("error", () => {
      console.error("Status was not delivered. Repeat the same read-only check.");
      process.exitCode = 1;
    });
    process.stdout.write(JSON.stringify({ status }) + "\n");
    return 0;
  } catch (error) {
    console.error(error instanceof Failure ? error.message
      : "Could not read the original queue. Keep the SQLite files together.");
    return 1;
  }
}

if (import.meta.main) process.exitCode = runCheckCsv(process.argv.slice(2));
