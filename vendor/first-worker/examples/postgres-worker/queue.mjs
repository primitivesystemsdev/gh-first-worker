// Use a pg.Pool pointed at the primary, with its default type parsers. Install
// schema.sql once. Derive owner from the authenticated session on every call.
import { types } from "node:util";

function invalid() {
  throw Object.assign(new TypeError("Invalid report key or JSON value."), { code: "INVALID_JOB" });
}

function key(job) {
  const { owner, id } = job ?? {};
  if (typeof owner !== "string" || !owner || owner !== owner.trim() ||
      !owner.isWellFormed() || /[\x00-\x1f\x7f]/.test(owner) || Buffer.byteLength(owner) > 256 ||
      typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id)) invalid();
  return [owner, id];
}

// Encode plain JSON with sorted object keys. Reject values JSON.stringify would
// silently transform, omit or round. Bound repeated references as we traverse.
function encode(value, limit) {
  const parts = [];
  function put(text) {
    limit -= Buffer.byteLength(text);
    if (limit < 0) invalid();
    parts.push(text);
  }
  function string(text) {
    if (text.length > limit || !text.isWellFormed() || text.includes("\0")) invalid();
    put(JSON.stringify(text));
  }
  function visit(v, depth) {
    if (v === null || typeof v === "boolean") return put(String(v));
    if (typeof v === "string") return string(v);
    if (typeof v === "number") {
      if (!Number.isFinite(v) || Object.is(v, -0) || (Number.isInteger(v) && !Number.isSafeInteger(v))) invalid();
      return put(String(v));
    }
    if (typeof v !== "object" || depth >= 32 || types.isProxy(v)) invalid();
    const array = Array.isArray(v);
    const proto = Object.getPrototypeOf(v);
    if (array ? proto !== Array.prototype : proto !== Object.prototype && proto !== null) invalid();
    const keys = Reflect.ownKeys(v);
    if (keys.length > limit || keys.some(k => typeof k !== "string")) invalid();
    if (array) {
      if (keys.pop() !== "length" || keys.length !== v.length) invalid();
    } else keys.sort();
    put(array ? "[" : "{");
    for (const [index, name] of keys.entries()) {
      const field = Object.getOwnPropertyDescriptor(v, name);
      if (!field.enumerable || !Object.hasOwn(field, "value")) invalid();
      if (index) put(",");
      if (array) {
        if (name !== String(index)) invalid();
      } else {
        string(name);
        put(":");
      }
      visit(field.value, depth + 1);
    }
    put(array ? "]" : "}");
  }
  visit(value, 0);
  return parts.join("");
}

async function read(pool, identity, input) {
  const { rows: [job] } = await pool.query(
    "SELECT input, status, result FROM primitive_reports.jobs WHERE owner = $1 AND id = $2",
    identity,
  );
  if (!job) return { status: "missing" };
  if (input !== undefined && input !== job.input) return { status: "conflict" };
  if (job.status === "succeeded") return { status: "succeeded", result: JSON.parse(job.result) };
  return { status: job.status };
}

export async function submit(pool, job) {
  const identity = key(job);
  const input = encode(job.input, 262144);
  const saved = await pool.query(
    `INSERT INTO primitive_reports.jobs (owner, id, input) VALUES ($1, $2, $3)
     ON CONFLICT (owner, id) DO NOTHING RETURNING status`,
    [...identity, input],
  );
  // A concurrent insert may only become visible in the next statement's snapshot.
  if (saved.rows.length) return { status: "pending" };
  return read(pool, identity, input);
}

// After a lost save reply, confirm the original input before trusting an ID.
export async function confirm(pool, job) {
  return read(pool, key(job), encode(job.input, 262144));
}

export async function status(pool, job) {
  return read(pool, key(job));
}

// Each claim spends one attempt, including crashes. Reap an expired third
// attempt in the same statement, without starting a fourth calculation.
const claim = `
  WITH next_job AS (
    SELECT owner, id, attempts = 3 AS exhausted FROM primitive_reports.jobs
    WHERE status = 'pending' AND (lease_until IS NULL OR lease_until <= clock_timestamp())
    ORDER BY created_at, owner, id
    LIMIT 1 FOR UPDATE SKIP LOCKED
  )
  UPDATE primitive_reports.jobs AS j SET
    attempts = CASE WHEN n.exhausted THEN j.attempts ELSE j.attempts + 1 END,
    status = CASE WHEN n.exhausted THEN 'failed' ELSE 'pending' END,
    claim_token = CASE WHEN NOT n.exhausted THEN gen_random_uuid() END,
    lease_until = CASE WHEN NOT n.exhausted THEN clock_timestamp() + interval '5 minutes' END
  FROM next_job AS n WHERE j.owner = n.owner AND j.id = n.id
  RETURNING j.owner, j.id, j.claim_token, j.status`;

// Keep the original expiry plus 25 minutes as an absolute cap. Send precise
// UTC text back to PostgreSQL without a JS Date or a session DateStyle.
const longClaim = claim + `,
    to_char((j.lease_until + interval '25 minutes') AT TIME ZONE 'UTC',
            'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS deadline`;

// Check the clock after acquiring the row lock, even if a competing writer
// held it past expiry. Renewal and completion use exactly the same fence.
const lockClaim = `
  WITH held AS (
    SELECT owner, id, lease_until FROM primitive_reports.jobs
    WHERE owner = $1 AND id = $2 AND claim_token = $3
    FOR UPDATE
  )`;
const unexpired = `
  FROM held WHERE j.owner = held.owner AND j.id = held.id AND held.lease_until > clock_timestamp()`;

// SQL NULL means a failed attempt. JSON null is "null".
const finish = `${lockClaim}
  UPDATE primitive_reports.jobs AS j SET
    status = CASE WHEN $4::text IS NOT NULL THEN 'succeeded'
                  WHEN j.attempts = 3 THEN 'failed' ELSE 'pending' END,
    result = $4, claim_token = NULL, lease_until = NULL${unexpired}
  RETURNING j.status`;

const renew = `${lockClaim}
  UPDATE primitive_reports.jobs AS j SET
    lease_until = LEAST(clock_timestamp() + interval '5 minutes', $4::timestamptz)${unexpired}
    AND $4::timestamptz > clock_timestamp()
  RETURNING j.id`;

const renewalMs = 2 * 60_000;
const limitMs = 30 * 60_000;

// Count pool and reply delays against the local budget. PostgreSQL enforces
// the hard limit even if JS timers stall. Use finite pool and query timeouts.
async function withRenewals(pool, params, started, report) {
  const expired = () => performance.now() - started >= limitMs;
  if (expired()) return;
  const controller = new AbortController();
  const loss = Promise.withResolvers();
  let timer;
  let inFlight;

  function abandon() {
    stop();
    loss.resolve();
    controller.abort();
  }

  function schedule(delay) {
    timer = setTimeout(() => { inFlight = extend(); }, delay);
  }

  async function extend() {
    if (expired()) return abandon();
    try {
      const { rows } = await pool.query(renew, params);
      if (!rows.length) return abandon();
      if (timer !== undefined) schedule(renewalMs);
    } catch (error) {
      loss.reject(error);
      controller.abort();
    }
  }

  function stop() {
    clearTimeout(timer);
    timer = undefined;
  }

  async function run() {
    const result = await report(controller.signal);
    stop();
    // A renewal already sent must succeed before we can try to save.
    await inFlight;
    if (expired()) return abandon();
    return result;
  }

  const elapsed = performance.now() - started;
  const watchdog = setTimeout(abandon, limitMs - elapsed);
  schedule(Math.max(0, renewalMs - elapsed));
  try {
    // Settle on loss even if the report ignores its signal. Only the caller
    // can write the result, so a late computation cannot finish the claim.
    return await Promise.race([run(), loss.promise]);
  } finally {
    stop();
    clearTimeout(watchdog);
  }
}

// Use a read-only calculation. A slow or interrupted worker can overlap a retry.
// No transaction or pool connection stays open while the function runs.
export function workOne(pool, calculate) {
  return work(pool, calculate, false);
}

// For reports that yield to the event loop. Check signal between pages.
export function workLongReport(pool, calculate) {
  return work(pool, calculate, true);
}

async function work(pool, calculate, long) {
  if (typeof calculate !== "function") throw new TypeError("Pass a report function.");
  const started = long ? performance.now() : 0;
  const { rows: [job] } = await pool.query(long ? longClaim : claim);
  if (!job) return { status: "idle" };
  if (job.status === "failed") return { status: "failed" };
  const { owner, id, claim_token } = job;
  const lease = [owner, id, claim_token];
  // A delayed reply might already refer to a replaced or expired claim.
  const { rows: [current] } = await pool.query(
    `SELECT input FROM primitive_reports.jobs
     WHERE owner = $1 AND id = $2 AND claim_token = $3 AND lease_until > clock_timestamp()`,
    lease,
  );
  if (!current) return { status: "lost" };

  async function report(signal) {
    try {
      const context = signal ? { owner, id, signal } : { owner, id };
      const output = await calculate(JSON.parse(current.input), context);
      if (!signal?.aborted) return encode(output, 65536);
    } catch {
      return null;
    }
  }

  const result = long
    ? await withRenewals(pool, [...lease, job.deadline], started, report)
    : await report();
  if (result === undefined) return { status: "lost" };
  // Database errors must propagate. A lost reply can hide a committed save.
  const { rows: [saved] } = await pool.query(finish, [...lease, result]);
  return { status: saved?.status ?? "lost" };
}
