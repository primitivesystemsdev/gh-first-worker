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

// Check the clock after acquiring the row lock, even if a competing writer
// held it past expiry. SQL NULL means a failed attempt. JSON null is "null".
const finish = `
  WITH held AS (
    SELECT owner, id, lease_until FROM primitive_reports.jobs
    WHERE owner = $1 AND id = $2 AND claim_token = $3
    FOR UPDATE
  )
  UPDATE primitive_reports.jobs AS j SET
    status = CASE WHEN $4::text IS NOT NULL THEN 'succeeded'
                  WHEN j.attempts = 3 THEN 'failed' ELSE 'pending' END,
    result = $4, claim_token = NULL, lease_until = NULL
  FROM held WHERE j.owner = held.owner AND j.id = held.id AND held.lease_until > clock_timestamp()
  RETURNING j.status`;

// Use a read-only calculation. A slow or interrupted worker can overlap a retry.
// No transaction or pool connection stays open while the function runs.
export async function workOne(pool, calculate) {
  if (typeof calculate !== "function") throw new TypeError("Pass a report function.");
  const { rows: [job] } = await pool.query(claim);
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

  let result;
  try {
    const output = await calculate(JSON.parse(current.input), { owner, id });
    result = encode(output, 65536);
  } catch {
    result = null;
  }
  // Database errors must propagate. A lost reply can hide a committed save.
  const { rows: [saved] } = await pool.query(finish, [...lease, result]);
  return { status: saved?.status ?? "lost" };
}
