import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { buildReport } from "./report.mts";
import { workOne } from "./queue.mjs";
import { handleReportRequest } from "./route.mjs";

const reports = "/reports";
const confirm = "/reports/requests/confirm";
const request = (path, init) => new Request("https://app.example" + path, init);
const post = body => ({ method: "POST", headers: { "content-type": "application/json" }, body });

async function expect(response, code, body, location = null) {
  const reply = await response;
  assert.equal(reply.status, code);
  assert.equal(reply.headers.get("cache-control"), "no-store");
  assert.equal(reply.headers.get("location"), location);
  assert.equal(reply.headers.get("retry-after"), code === 202 ? "2" : null);
  assert.deepEqual(await reply.json(), body);
  return reply;
}

test("authorize before reading, and route each method explicitly", async () => {
  const save = request(reports, post('{"id":"one","input":null}'));
  await expect(handleReportRequest(save, null), 401, { error: "unauthenticated" });
  assert.equal(save.bodyUsed, false);
  for (const [path, method, allow] of [
    [reports, "GET", "POST"], [confirm, "GET", "POST"], ["/reports/one", "POST", "GET"],
  ]) {
    const response = handleReportRequest(request(path, { method }), "owner");
    const reply = await expect(response, 405, { error: "method_not_allowed" });
    assert.equal(reply.headers.get("allow"), allow);
  }
  for (const path of ["/other/one", "/reports/", "/reports/one/two"]) {
    await expect(handleReportRequest(request(path), "owner"), 404, { status: "missing" });
  }
});

test("the two POSTs reject ambiguous input and count the actual bytes", async () => {
  for (const path of [reports, confirm]) {
    const send = init => handleReportRequest(request(path, init), "owner");
    await expect(send({ method: "POST", body: "{}" }), 415, { error: "json_required" });
    for (const text of [
      "null", "{}", '{"id":"one"}', '{"id":"bad/id","input":0}',
      '{"id":"one","owner":"someone-else","input":1}',
      '{"id":"one","input":{"amount":1,"amount":2}}',
      '{"id":"one","input":9007199254740993}',
      '{"id":"one","input":{"month":"2026-11","month":"2026-12"}}',
      '{"id":"one","input":{"month":"2026-13"}}',
      '{"id":"one","input":{"month":"0000-11"}}',
      '{"id":"one","input":{"month":"2026-11","owner":"alice"}}',
    ]) await expect(send(post(text)), 400, { error: "invalid_request" });

    let cancelled = false;
    const body = new ReadableStream({
      pull(controller) { controller.enqueue(new Uint8Array(8192)); },
      cancel() { cancelled = true; },
    });
    await expect(send({ ...post(body), duplex: "half" }), 413, { error: "too_large" });
    assert.equal(cancelled, true);
  }
});

// The caller supplies a disposable database with both SQL files installed, no
// pending jobs and no other workers. No connection is opened on import.
export async function exerciseReportRoute(pool) {
  const id = "route-" + randomUUID();
  const path = reports + "/" + id;
  const alice = "demo-alice";
  const bob = "demo-bob";
  const original = { id, input: { month: "2026-11" } };
  const changed = { id, input: { month: "2026-12" } };
  const send = (owner, url, job) => handleReportRequest(
    request(url, job && post(JSON.stringify(job))), owner, pool,
  );

  await expect(send(alice, confirm, original), 404, { status: "missing" });
  await send(alice, reports, original); // Simulate losing the reply.
  await expect(send(alice, confirm, original), 202, { status: "pending" }, path);
  await expect(send(alice, path), 202, { status: "pending" });
  for (const url of [reports, confirm]) {
    await expect(send(alice, url, changed), 409, { status: "conflict" });
  }
  await expect(send(bob, path), 404, { status: "missing" });
  await expect(send(bob, confirm, original), 404, { status: "missing" });

  const run = () => workOne(pool, (input, key) => buildReport(pool, input, key));
  const completed = await run();
  assert.equal(completed.status, "succeeded");
  const done = { status: "succeeded", result: {
    month: "2026-11", ordersChecked: 5, overpaidCents: 2599, underpaidCents: 2500,
    exceptions: [
      { orderId: "order-1002", problem: "possible_duplicate", differenceCents: 2599 },
      { orderId: "order-1005", problem: "underpaid", differenceCents: -2500 },
    ],
  } };
  await expect(send(alice, path), 200, done);
  await expect(send(alice, confirm, original), 200, done, path);
  await expect(send(alice, reports, original), 200, done, path);
  await expect(send(bob, path), 404, { status: "missing" });
  await expect(send(bob, reports, original), 202, { status: "pending" }, path);
  assert.equal((await run()).status, "succeeded");
  await expect(send(bob, path), 200, { status: "succeeded", result: {
    month: "2026-11", ordersChecked: 2, overpaidCents: 500, underpaidCents: 0,
    exceptions: [{ orderId: "order-1002", problem: "overcharged", differenceCents: 500 }],
  } });
  await expect(send(alice, path), 200, done);
}
