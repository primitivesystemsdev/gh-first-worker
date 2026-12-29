import { LOG_MAX_BYTES, logTrace } from "./log-trace.mjs";
import { parseTrace, replay } from "./replay.mjs";
import { demoTrace } from "./scenarios.mjs";

const MAX_BYTES = 256 * 1024;
const MAX_DEADLINE_MS = 86_400_000;
const MAX_SLOTS = 64;
const MAX_TRIALS = 128;
// A full-size result plus room for the fixed fields around it.
const MAX_RECORD_BYTES = MAX_BYTES + 256;
const USAGE = "Usage: --size <deadline-ms> <max-slots> [--demo | --trial-arrivals 0,0,... | --timing-log]";
const TRACE_INPUT = {
  maxBytes: MAX_BYTES,
  limit: "256 KiB",
  name: "trace",
  title: "Trace input",
  terminal: "Pipe or redirect a trace to stdin, or use --demo.",
};
const LOG_INPUT = {
  maxBytes: LOG_MAX_BYTES,
  limit: "2 MiB",
  name: "timing log",
  title: "Timing log",
  terminal: "Pipe or redirect a timing log to stdin.",
};

function parseInteger(value, max, message) {
  const number = typeof value === "string" && /^[1-9][0-9]*$/.test(value) ? Number(value) : NaN;
  if (!(number <= max)) throw new Error(message);
  return number;
}

function parseArrivals(value) {
  const parts = typeof value === "string" ? value.split(",", MAX_TRIALS + 1) : [];
  const arrivals = parts.map((part) => (/^(0|[1-9][0-9]*)$/.test(part) ? Number(part) : NaN));
  const valid = arrivals.length >= 1 && arrivals.length <= MAX_TRIALS &&
    arrivals.every((ms, i) => ms <= MAX_DEADLINE_MS && (i === 0 || ms >= arrivals[i - 1]));
  if (!valid) {
    throw new Error("Trial arrivals must be 1 to 128 ordered, comma-separated integers from 0 to 86400000 ms.");
  }
  return arrivals;
}

function parseArgs(args) {
  if (!Array.isArray(args) || args.length < 2 || args.length > 4) throw new Error(USAGE);
  if (args.slice(0, 2).some(arg => typeof arg === "string" && arg.startsWith("--"))) throw new Error(USAGE);
  if (args.length === 3 && args[2] !== "--demo" && args[2] !== "--timing-log") throw new Error(USAGE);
  if (args.length === 4 && args[2] !== "--trial-arrivals") throw new Error(USAGE);
  return {
    deadlineMs: parseInteger(args[0], MAX_DEADLINE_MS, "Deadline must be an integer from 1 to 86400000 ms."),
    maxSlots: parseInteger(args[1], MAX_SLOTS, "Max slots must be an integer from 1 to 64."),
    demo: args[2] === "--demo",
    timingLog: args[2] === "--timing-log",
    arrivals: args.length === 4 ? parseArrivals(args[3]) : null,
  };
}

async function readText(input, { maxBytes, limit, name, title, terminal }) {
  if (input.isTTY) throw new Error(terminal);

  // Copy into one fixed buffer so many tiny chunks are not retained.
  const bytes = Buffer.alloc(maxBytes);
  let size = 0;
  let oversized = false;
  try {
    for await (const chunk of input) {
      // Decoded strings may already have lost invalid bytes.
      if (!(chunk instanceof Uint8Array)) throw new TypeError("Expected bytes");
      // Leaving the loop destroys the stream, so a live pipe is not drained.
      if (size + chunk.length > maxBytes) {
        oversized = true;
        break;
      }
      bytes.set(chunk, size);
      size += chunk.length;
    }
  } catch {
    // Drop the original error: it may contain paths or input data.
    throw new Error(`Could not read ${name} bytes from stdin.`);
  }
  if (oversized) throw new Error(`${title} exceeds ${limit}.`);

  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, size));
  } catch {
    throw new Error(`${title} must be valid UTF-8.`);
  }
  // With ignoreBOM, the decoder keeps a leading BOM so it can be rejected here.
  if (text.startsWith("\uFEFF")) throw new Error(`${title} must not start with a BOM.`);
  return text;
}

// Returns the calculation time in whole ms, or null for any invalid record.
function trialRunMs(bytes) {
  try {
    // ignoreBOM keeps a BOM in the text, so JSON.parse rejects it.
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    const { result, calculationMs } = JSON.parse(text);
    if (result === undefined || !Number.isFinite(calculationMs)) return null;
    if (calculationMs < 0 || calculationMs > MAX_DEADLINE_MS) return null;
    if (Buffer.byteLength(JSON.stringify(result)) > MAX_BYTES) return null;
    // Rebuild what --try-function prints. Any extra, missing or duplicate key
    // at any depth makes the text differ.
    const expected = JSON.stringify({
      mode: "temporary", id: "try-1", before: "pending", after: "succeeded",
      result, queue: { pending: 0, completed: 1 }, calculationMs,
    });
    return text === expected ? Math.max(1, Math.ceil(calculationMs)) : null;
  } catch {
    return null;
  }
}

async function readTrials(input, arrivals) {
  if (input.isTTY) throw new Error("Pipe or redirect trial records to stdin.");

  const badRecord = "Each trial must be one complete successful timed --try-function record on its own line.";
  const badCount = "Provide exactly one trial record per arrival.";
  // Copy into one fixed buffer so earlier chunks and records are not retained.
  const record = Buffer.alloc(MAX_RECORD_BYTES);
  const rows = [];
  let size = 0;
  let problem;
  try {
    // Leaving the loop destroys the stream, so a live pipe is not drained.
    read: for await (const chunk of input) {
      if (!(chunk instanceof Uint8Array)) throw new TypeError("Expected bytes");
      let start = 0;
      while (start < chunk.length) {
        if (rows.length === arrivals.length) {
          problem = badCount;
          break read;
        }
        const newline = chunk.indexOf(0x0a, start);
        const part = chunk.subarray(start, newline === -1 ? chunk.length : newline);
        if (size + part.length > MAX_RECORD_BYTES) {
          problem = "A trial record exceeds the size limit.";
          break read;
        }
        record.set(part, size);
        size += part.length;
        if (newline === -1) break;

        const runMs = trialRunMs(record.subarray(0, size));
        if (runMs === null) {
          problem = badRecord;
          break read;
        }
        rows.push([arrivals[rows.length], runMs]);
        size = 0;
        start = newline + 1;
      }
    }
  } catch {
    // Drop the original error: it may contain paths or input data.
    throw new Error("Could not read trial bytes from stdin.");
  }
  if (!problem && size > 0) problem = badRecord;
  if (!problem && rows.length !== arrivals.length) problem = badCount;
  if (problem) throw new Error(problem);
  return rows;
}

export async function readTimingLog(input) {
  return logTrace(await readText(input, LOG_INPUT));
}

export async function runSizing(args, input = process.stdin) {
  const { deadlineMs, maxSlots, demo, timingLog, arrivals } = parseArgs(args);
  let rows;
  let observed;
  if (arrivals) {
    rows = await readTrials(input, arrivals);
  } else if (timingLog) {
    ({ rows, observed } = await readTimingLog(input));
  } else {
    rows = parseTrace(demo ? demoTrace : await readText(input, TRACE_INPUT));
  }

  const comparisons = Array.from({ length: maxSlots }, (_, index) => {
    const { schedule, count, ...summary } = replay(rows, { slots: index + 1, deadlineMs });
    return summary;
  });

  return {
    ...(arrivals && { basis: "modeled arrivals, calculation time only" }),
    count: rows.length,
    deadlineMs,
    maxSlots,
    lateEvenWithoutWaiting: rows.filter(([, runMs]) => runMs > deadlineMs).length,
    firstOnTimeSlots: comparisons.find(({ late }) => late === 0)?.slots ?? null,
    ...(observed && { observed }),
    comparisons,
  };
}
