import { parseJobInput } from "../examples/check-job-input.mjs";
import { choose } from "../examples/worker-planner/placement.mjs";

const MAX_BYTES = 4 * 1024;

// Keep the example in sync with the report preset in where/viewer.mjs.
const DEMO = {
  existingQueueMeetsDeadline: false,
  mayRunInRequest: false,
  mayRunInBrowser: false,
  sharedPrivateDisk: true,
  calculation: "standalone_typescript",
  jobSize: "small",
  data: "non_sensitive",
};

// Only this preset promises a specific database and a read-only TypeScript query.
// Piped facts with calculation "other" could describe a different kind of work.
function queryDemo() {
  const plan = choose({ ...DEMO, sharedPrivateDisk: false, calculation: "other", data: "sensitive" });
  return {
    ...plan,
    reason: "This 90-second sample needs live PostgreSQL rows after the tab closes. " +
      "The app has no queue or shared disk. " + plan.reason,
    nextCheck: "If a save is uncertain, skip setup. Recheck access and confirm the original owner, ID and input " +
      "with the same worker, schema and primary. Do not resubmit. " +
      "For a new trial, review and save the guide's bills.mts in an empty private folder. " +
      "Run First Worker with --init --postgres --report './bills.mts#buildReport'. " +
      "Setup doesn't run your code or connect to PostgreSQL. Each attempt reads current rows. Check the result fits 64 KiB.",
    guide: "https://github.com/primitivesystemsdev/examples/blob/627ad9df65ac22636bb6ee0549ea66b991304963/examples/postgres-report/README.md",
  };
}

async function readFacts(input) {
  if (input.isTTY) throw new Error("Pipe or redirect one JSON object to stdin, or use --demo.");

  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of input) {
      // Decoded strings may already have lost invalid bytes.
      if (!(chunk instanceof Uint8Array)) throw new TypeError("Expected bytes");
      size += chunk.byteLength;
      // Leaving the loop destroys the stream, so a live pipe is not drained.
      if (size > MAX_BYTES) break;
      chunks.push(chunk);
    }
  } catch {
    // Drop the original error: it may contain paths or input data.
    throw new Error("Could not read JSON bytes from stdin. Check the source and try again.");
  }
  if (size > MAX_BYTES) throw new Error("Input exceeds 4 KiB. Provide only the placement facts.");

  try {
    return parseJobInput(Buffer.concat(chunks));
  } catch (error) {
    // Parser messages are fixed text. Keep the message and drop the cause.
    throw new Error(error.message);
  }
}

export async function runPlacement(args, input = process.stdin) {
  if (Array.isArray(args)) {
    if (args.length === 0) return choose(await readFacts(input));
    if (args.length === 1 && args[0] === "--demo") return choose(DEMO);
    if (args.length === 2 && args[0] === "--demo" && args[1] === "query") return queryDemo();
  }
  throw new Error("Pipe one JSON object with no other options, or use --demo or --demo query.");
}
