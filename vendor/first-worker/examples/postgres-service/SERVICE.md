# Keep the report worker running

[service.mjs](service.mjs) polls PostgreSQL until you stop it.
For a scheduled job, [run one pass](#pick-up-at-most-one-report).
Installing these files starts nothing. Run the service in its own Node
process, separate from your web app. Use Node 24.24+ on 24.x or 26.15.1+ on 26.x.

## Add your pool

Create `pool.mjs` beside `service.mjs`. Re-export a configured `pg.Pool` from
your server code as `pool`. Adjust the path and export name in this example.

```js
export { reportWorkerPool as pool } from "../../server/database.mjs";
```

- The worker calls `pool.end()` when it stops. Give it a dedicated pool that
  nothing else in the process uses.
- Node must load the module directly, without framework imports or path aliases.
- Keep credentials in the app’s existing configuration.
- Connect to the primary with a restricted role, autocommit and the default
  type parsers. Verify TLS on remote connections. Bound connection and query
  times and set a server statement timeout.

## Check pickup with sample orders

Use a fresh, disposable database with no other worker running.

1. In terminal A, run `cd postgres-worker/server` from the app root.
   Review `schema.sql`, `demo-orders.sql` and `demo.mjs`. Follow **Set up
   the local database** in the installed `README.md` through
   `node demo.mjs confirm`. Expect `pending`. Stop before `node demo.mjs work`.
   Leave terminal A open.
2. Open terminal B at the app root. It has its own environment. Configure
   the pool here for the same local host, port, user and `primitive_worker_demo`
   database as terminal A. Check the target before you start the worker.
   The worker can claim any eligible job in that queue.

   ```sh
   node postgres-worker/server/service.mjs
   ```

   `Report worker polling.` means the modules loaded and the pool has the
   methods it needs. It doesn't prove database access.
3. In terminal A, read the saved `november` request.

   ```sh
   node demo.mjs status
   ```

   Expect `succeeded` with two exceptions, `order-1002` and `order-1005`.
   If it still says `pending`, check again. A worker can hold the lease
   while it waits for a database lock. Check the target, role and worker
   output before diagnosing a missed pickup. Leave the original request intact.
4. Press Ctrl+C in terminal B. An idle worker closes its pool and
   exits with status 0. Run `node demo.mjs status` again to confirm the report
   is still saved.

If step 1 returns `succeeded`, that request can't test pickup. Leave the
database alone. If you have connected the authenticated routes, try
`check-orders` under **Try an interrupted request** in the installed
`route.md`. Start the service instead of running `node demo.mjs work`.
Use `GET /reports/check-orders` as the same account after confirmation.
The CLI status command always checks `november`.

## Pick up at most one report

For a scheduled job or a manual run, use the same setup as above. In
terminal B, run this in place of the polling command.

```sh
node postgres-worker/server/service.mjs --once
```

The process makes one claim attempt and closes its pool. Check the original
request in terminal A with `node demo.mjs confirm` before starting another
execution. The worker can pick **any eligible report** in the queue.

| Exit | What you see | What to do |
| --- | --- | --- |
| 0 | `{"status":"succeeded"}` | One report finished. Read your own receipt to see if it was yours. |
| 0 | `{"status":"idle"}` | Nothing was available. Another worker may hold a lease or a row lock. |
| 1 | An error on stderr | Check the saved status. A write can succeed even when the reply is lost. |
| 2 | Usage | Check the flags before starting another process. |

If you have just one request and no other worker, the first run should
succeed and the second should be idle. A failed or exhausted claim ends the
pass too. There is no automatic second pickup. Two overlapping executions
can process different reports.

For a separate queue that meets the [closed-month requirements](#run-a-long-report-on-a-closed-month),
use `--once --closed-month` in that order. Older copies can ignore flags.
Check your installed service before scheduling it.

## Run a long report on a closed month

Use this only if **every** request is for orders that can no longer change.
Each page of 1,000 rows sees its own snapshot. A late order can be missed
and an edit can mix old and new totals. The worker cannot check this for you.
Use a separate queue. Never mix modes or run `node demo.mjs work` on it.

Use the current examples checkout for a new trial. Older ZIP and shadcn
copies only support the default worker and may ignore the flag.

1. Follow **From an examples checkout** in `examples/postgres-worker/README.md`.
   Copy `examples/postgres-service/service.mjs` into the trial’s `server/`
   beside `queue.mjs`, `report.mts` and `input.mjs` from the same checkout.
2. Add your own `pool.mjs` there. Allow two connections so the worker can
   renew while reading. Set finite `connectionTimeoutMillis`, `statement_timeout`
   and `query_timeout` well below five minutes.
3. In terminal A, follow **Set up the local database** through
   `node demo.mjs confirm`. Only continue on `pending`. In terminal B,
   run this from the trial’s `server/` with the same database settings.

```sh
node service.mjs --closed-month
```

Look for `Closed-month report worker polling.` Check the result in terminal A
with `node demo.mjs status`. Expect the same two exceptions. The saved
JSON still has to fit in 64 KiB.

The five-minute lease renews two minutes after the claim request, then
two minutes after each renewal reply. Allow time to save within the
30-minute limit per claim. If renewal fails or the reply is lost, the
worker stops paging and skips the save. A read already in progress can
still overlap a retry. PostgreSQL checks the claim token and expiry before
accepting a result.

## If something fails

| Message | What to check |
| --- | --- |
| `Report worker could not start or stop cleanly.` | Whether the worker files match and plain Node can load the named export in `pool.mjs`. |
| `Report worker pass failed. Check database access and schema.` | The database target, role and installed `schema.sql`. The worker keeps retrying. |
| `Report did not finish. Check its saved status.` | The saved request and your report code. |

The messages omit the original error because it can contain private data.

## Run it beside your app

- Keep your web start command unchanged. Give the worker its own command in
  your process manager or a second service. It opens no port.
- Don't import `service.mjs` from a route. It polls only when Node runs it directly.
- SIGTERM or SIGINT wakes an idle worker and stops new passes. An active
  pass can still renew and save. Allow time for it to finish and for the pool
  to close. These signals do not cancel running SQL.
- Idle checks back off to 30 seconds, so a new request can wait that long.
- After a forced stop, another pass can reclaim an expired job or mark it
  failed after three attempts. Keep the report read-only. The default worker
  must finish within five minutes.

Read **Before using real orders** in the installed `README.md` first.
