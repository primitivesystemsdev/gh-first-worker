// Keep only relative arrivals and durations. A log cannot show unfinished work.
export const LOG_MAX_BYTES = 2 * 1024 * 1024;
// Bound both the browser draft and the CLI input before splitting into lines.
// The row and duration limits match the CSV replay.
const LOG_MAX_ROWS = 10_000;
const LOG_MAX_MS = 86_400_000;

// JSON.parse would hide duplicate keys and round large integers, so match the exact shape.
const FIELD = String.raw`[ \t]*"(arrivedAtMs|startedAtMs|finishedAtMs)"[ \t]*:[ \t]*(0|[1-9]\d*)[ \t]*`;
const ROW = new RegExp(String.raw`^[ \t]*\{${FIELD},${FIELD},${FIELD}\}[ \t]*$`);

// Errors carry a row number and a reason, never the input itself.
function refuse(row, reason) {
  throw new Error(`row ${row}: ${reason}`);
}

function parseRow(line, index) {
  const row = index + 1;
  const match = ROW.exec(line);
  const fields = new Map(match ? [
    [match[1], Number(match[2])],
    [match[3], Number(match[4])],
    [match[5], Number(match[6])],
  ] : []);
  // A duplicate key leaves fewer than three entries.
  if (fields.size !== 3) {
    refuse(row, 'expected only arrivedAtMs, startedAtMs and finishedAtMs as unsigned integers');
  }
  if (![...fields.values()].every(Number.isSafeInteger)) refuse(row, 'a time is not a safe integer');

  const arrived = fields.get('arrivedAtMs');
  const started = fields.get('startedAtMs');
  const finished = fields.get('finishedAtMs');
  if (started < arrived) refuse(row, 'startedAtMs is before arrivedAtMs');
  if (finished <= started) refuse(row, 'finishedAtMs must be after startedAtMs');
  if (finished - started > LOG_MAX_MS) refuse(row, `run time exceeds ${LOG_MAX_MS} ms`);
  return { row, arrived, started, finished };
}

export function logTrace(text) {
  if (typeof text !== 'string' || text.length > LOG_MAX_BYTES ||
      new TextEncoder().encode(text).byteLength > LOG_MAX_BYTES) {
    throw new Error('Timing log exceeds 2 MiB.');
  }
  const lines = text.split(/\r?\n/, LOG_MAX_ROWS + 2);
  if (lines.at(-1) === '') lines.pop();
  if (lines.length === 0) throw new Error('input is empty');
  if (lines.length > LOG_MAX_ROWS) refuse(LOG_MAX_ROWS + 1, `more than ${LOG_MAX_ROWS} rows`);

  // The sort is stable, so ties keep input order.
  const jobs = lines.map(parseRow).sort((a, b) => a.arrived - b.arrived);
  const origin = jobs[0].arrived;
  let maxWaitMs = 0;
  let lastFinishMs = 0;
  let maxTotalMs = 0;
  const rows = [];
  for (const { row, arrived, started, finished } of jobs) {
    if (arrived - origin > LOG_MAX_MS) refuse(row, `arrival is over ${LOG_MAX_MS} ms after the earliest`);
    maxWaitMs = Math.max(maxWaitMs, started - arrived);
    lastFinishMs = Math.max(lastFinishMs, finished - origin);
    maxTotalMs = Math.max(maxTotalMs, finished - arrived);
    rows.push([arrived - origin, finished - started]);
  }

  return { rows, observed: { maxWaitMs, maxTotalMs, lastFinishMs } };
}
