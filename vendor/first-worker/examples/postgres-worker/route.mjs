// The app authenticates and authorizes the owner on every request.
import { parseJobInput } from "../check-job-input.mjs";
import { isReportInput } from "./input.mjs";
import { confirm, status, submit } from "./queue.mjs";

const validId = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const maxBytes = 64 * 1024;

function reply(code, body, headers) {
  return Response.json(body, {
    status: code, headers: { "cache-control": "no-store", ...headers },
  });
}

const invalid = () => reply(400, { error: "invalid_request" });
const missing = () => reply(404, { status: "missing" });
const unknown = () => reply(503, { status: "unknown" });

async function readJob(request) {
  // Count the actual bytes even if Content-Length is missing or wrong.
  const bytes = Buffer.alloc(maxBytes);
  let size = 0;
  for await (const chunk of request.body ?? []) {
    if (size + chunk.byteLength > maxBytes) return;
    bytes.set(chunk, size);
    size += chunk.byteLength;
  }
  return parseJobInput(bytes.subarray(0, size));
}

export async function handleReportRequest(request, owner, pool, reports = "/reports") {
  if (typeof owner !== "string" || !owner.trim()) return reply(401, { error: "unauthenticated" });

  // Use one app-configured mount for both reads and writes. Never infer it from the URL.
  if (reports !== "/reports" && reports !== "/api/reports") return unknown();
  const { pathname } = new URL(request.url);
  const check = pathname === reports + "/requests/confirm";
  const post = check || pathname === reports;
  let job;
  if (post) {
    if (request.method !== "POST") return reply(405, { error: "method_not_allowed" }, { allow: "POST" });
    if (!/^application\/json\s*(;|$)/i.test(request.headers.get("content-type") ?? "")) {
      return reply(415, { error: "json_required" });
    }
    let body;
    try {
      body = await readJob(request);
    } catch {
      return invalid();
    }
    if (body === undefined) return reply(413, { error: "too_large" });
    if (!body || typeof body.id !== "string" || !validId.test(body.id) ||
        !Object.hasOwn(body, "input") || !isReportInput(body.input) || Object.keys(body).length !== 2) return invalid();
    job = { owner, id: body.id, input: body.input };
  } else {
    const id = pathname.startsWith(reports + "/") ? pathname.slice(reports.length + 1) : "";
    if (!validId.test(id)) return missing();
    if (request.method !== "GET") return reply(405, { error: "method_not_allowed" }, { allow: "GET" });
    job = { owner, id };
  }

  try {
    // Only POST /reports can save work. A confirmation checks the original input.
    const lookup = check ? confirm : post ? submit : status;
    const saved = await lookup(pool, job);
    const location = post ? { location: reports + "/" + job.id } : {};
    switch (saved.status) {
      case "pending": return reply(202, { status: "pending" }, { ...location, "retry-after": "2" });
      case "succeeded": return reply(200, { status: "succeeded", result: saved.result }, location);
      case "failed": return reply(200, { status: "failed" }, location);
      case "conflict": return reply(409, { status: "conflict" });
      case "missing": return missing();
      default: return unknown();
    }
  } catch (error) {
    // A database error can include private data. A failed reply may follow a commit.
    return error?.code === "INVALID_JOB" ? invalid() : unknown();
  }
}
