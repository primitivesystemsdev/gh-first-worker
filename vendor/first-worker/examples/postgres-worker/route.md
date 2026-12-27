# Return 202 for a report and recover a lost reply

A report takes 90 seconds and your HTTP request times out after 10. If your
Node app already uses PostgreSQL, the API can save a request there and a
separate worker can finish it on another machine. Both use the same database.

## Wire the three routes

Follow [the local setup](README.md#run-one-report-locally). Pass the original,
unread Fetch request and your existing `pg.Pool` to [the handler](route.mjs).
Keep the files together so the handler can find the JSON checker, queue
and [month validator](input.mjs). Only the worker imports the TypeScript
report. This import starts at the app root after a shadcn install.

```ts
import { handleReportRequest } from "./postgres-worker/server/route.mjs"

export async function reports(request: Request): Promise<Response> {
  const owner = await authorizedReportOwner(request)
  return handleReportRequest(request, owner, pool)
}
```

Supply `pool` and `authorizedReportOwner` from your server. Check the current
permission on every request. Use a stable account and user identifier from
the session, never a caller-supplied owner. Return no identity for an
unauthenticated caller. Keep the app’s CSRF checks and rate limits.

| Method and path | What it does |
| --- | --- |
| `POST /reports` | Save once or return the existing report for the same owner, ID and input. |
| `POST /reports/requests/confirm` | Compare the original ID and input without saving anything. |
| `GET /reports/:id` | Read a confirmed request as the same owner. |

### Keep an existing reports page

For a new installation, reserve `/api/reports` and its children if your app
already uses `/reports`. Stop on a conflict. Use matching npm templates that
export `reportPath` and assume no base path, rewrites or trailing slash.
Keep the original route and database for any report already sent.

1. In the app copy of `client.ts.template`, change the value of `reportPath`
   to `"/api/reports"`. Keep this public constant separate from server secrets.
2. Use **one** route below instead of the default. Keep the session,
   permission and origin checks. Add the indicated import to the route.

| App | Route file and changes | Import |
| --- | --- | --- |
| Next.js | `app/api/reports/[[...path]]/route.ts`. Add one more `../` to both existing imports. | `import { reportPath } from "../../../../lib/order-report";` |
| TanStack Start | `src/routes/api.reports.$.ts`. Use `createFileRoute("/api/reports/$")`. | `import { reportPath } from "../lib/order-report";` |

In either route, pass the same path to the handler.

```ts
return handleReportRequest(request, owner, pool, reportPath);
```

In TanStack's optional `November.tsx`, import `reportPath` alongside
`orderReport` and set the JSON link to `href={reportPath + "/november"}`.

Use `/api/reports` throughout the walkthrough below. After a lost reply,
send the same ID and month to `POST /api/reports/requests/confirm`.
A GET checks only the owner and ID. Never retry a save on another path.

## Try an interrupted request

Use the local demo database with no other workers or pending jobs. In your
test harness, use `demo-alice` as the authorized account. Send this synthetic
body to `POST /reports` as `application/json`. Keep the original request in
your app. Its ID differs from the terminal demo.

```json
{"id":"check-orders","input":{"month":"2026-11"}}
```

1. Ignore the reply. Send the same body to `POST /reports/requests/confirm`.
   Expect 202, `{"status":"pending"}` and `Location: /reports/check-orders`.
2. From the demo server directory, run `node demo.mjs work` once. It picks
   the waiting job. In an app, run the [worker process](README.md#return-202-from-your-app).
3. Read `GET /reports/check-orders`. Expect 200, `succeeded` and five orders
   checked. A confirmation now returns the same report. A different account
   gets 404.
4. Change only the month to `2026-12` and confirm again. Expect 409.
   The original November report is still available.

While pending, wait at least the `Retry-After` interval in seconds before
checking again. Stop on 200, including `{"status":"failed"}`. A 409 means this
ID is already in use for different input. A 404 means no matching record is
visible. A 503 leaves the outcome unknown. After a lost save reply, the
original write may still be in flight. Confirm again before deciding whether
to resubmit the same approved request. Never infer a match from the ID alone.

Both POSTs accept up to 64 KiB of UTF-8 JSON with exactly `id` and `input`.
Use 1–64 ASCII letters, digits, dots, underscores or hyphens for the ID,
starting with a letter or digit. This report accepts exactly one input field,
`month`, in `YYYY-MM` format. An invalid month returns 400 before any save.
Use [the same field check](input.mjs) on both sides when you adapt it.

Run `node --test route.test.mjs` here to check the routes without a database.
To run [the full test](route.test.mjs) on a disposable database with both
SQL files installed, stop other workers and finish pending jobs first. Use
`await exerciseReportRoute(pool)` from that module. It saves a request for
each account and checks each result after a worker finishes.
