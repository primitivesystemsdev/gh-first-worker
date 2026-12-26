# Run a TypeScript report in a PostgreSQL background worker

Your app can save a request in PostgreSQL, but it can’t keep a connection to the customer open for 90 seconds. The worker needs to read live orders. It can run on a different machine with access to the same database.

Try a month-end report. Close the submitting process, check that the request survived and let a second process find it. The sample is quick. It uses ten synthetic orders, two accounts and no external service.

If a queue already handles the job, keep it. This example needs somewhere to run a worker. PostgreSQL stores the request and the result. It won’t start the process for you.

## Run one report locally

Use Node 24.24+ on 24.x or 26.15.1+ on 26.x, npm 11 and Bash or Zsh. You’ll need a local PostgreSQL 17 server, `createdb`, `psql` and an account allowed to create a disposable UTF-8 database. Use a clean shell pointed at your local server. Keep production credentials out of it.

**From the ZIP**, verify the published SHA-256, extract into an empty folder and run these commands from that folder. Review `package.json` first. It pins `pg` to 8.23.1. npm resolves its dependencies.

```sh
cd postgres-worker &&
npm install --workspaces=false --ignore-scripts &&
cd server &&
pwd -P
```

Then go to [the local database](#set-up-the-local-database).

**From an examples checkout**, copy these files into an empty project. From the repository root, run

```sh
trial="$(mktemp -d "${TMPDIR:-/tmp}/month-end.XXXXXXXX")" &&
cp examples/check-job-input.mjs "$trial/" &&
cp -R examples/postgres-worker "$trial/server" &&
cd "$trial" &&
printf '%s\n' '{"name":"month-end","private":true}' > package.json &&
npm install --workspaces=false --ignore-scripts --save-exact pg@8.23.1 &&
cd server &&
pwd -P
```

**Installed with shadcn?** Skip the copy. From the app root, run `cd postgres-worker/server`. The item includes `pg` and its types. Review [the queue schema](schema.sql), [the orders](demo-orders.sql) and [the command](demo.mjs) first.

## Set up the local database

Set `PGHOST` to the local socket directory, often `/tmp` on macOS or `/var/run/postgresql` on Linux. For local TCP use `127.0.0.1`. Set `PGUSER` and `PGPORT` if needed. Adjust the first line before running the block once. **Stop on any error**, including an existing database. Never reuse a database containing someone else’s work.

```sh
export PGHOST=/tmp PGDATABASE=primitive_worker_demo
createdb --encoding=UTF8 --template=template0 "$PGDATABASE" &&
psql -X -v ON_ERROR_STOP=1 -f schema.sql &&
psql -X -v ON_ERROR_STOP=1 -f demo-orders.sql
```

Submit once. Each command is a separate process.

```sh
node demo.mjs submit
```

Expect `{"status":"pending"}`. If you missed the reply, use the same directory and database and go straight to confirmation.

```sh
node demo.mjs confirm
```

Only run the worker if confirmation returns `pending`. If it’s already `succeeded`, read the result with `node demo.mjs status`. On `missing`, `conflict` or a connection error, stop and check the database and original request.

Choose one worker for this queue. For orders that can still change, run the single query below. For the same demo with fixed data, you can substitute [the closed-month worker](#when-the-report-takes-more-than-five-minutes).

```sh
node demo.mjs work
node demo.mjs status
```

You don’t pass an ID to the worker. It picks the oldest available job. Expect `succeeded` and a report with these two exceptions among Alice’s five November orders.

| Order | Difference in cents | What to review |
| --- | ---: | --- |
| order-1002 | +2599 | Two equal payments cover the full order twice. |
| order-1005 | -2500 | The customer paid 5000 of 7500. |

A split payment and a refunded duplicate both balance. Bob’s account also has an `order-1002`. His order is 500 cents over, and stays out of Alice’s report.

## When the report takes more than five minutes

Use this only for a **closed month**. Freeze the orders, payments and refunds first. Each page sees its own database snapshot. If someone adds or edits an order mid-run, you can miss it or mix totals from two points in time. The worker can’t tell whether the month is closed.

With a fresh queue and the demo request confirmed as `pending`, run these commands in place of the previous pair.

```sh
node demo.mjs work-closed-month
node demo.mjs status
```

Expect the same two exceptions. The worker reads up to 1,000 orders per page, keeping the exceptions and running totals. The demo fits on one page. To run it from your own process, give the pool at least two connections so a renewal can run during a read.

```js
import { Pool } from "pg";
import { workLongReport } from "./queue.mjs";
import { buildClosedMonth } from "./report.mts";

const pool = new Pool({
  max: 2,
  connectionTimeoutMillis: 5000,
  statement_timeout: 50000,
  query_timeout: 55000,
});
pool.on("error", () => console.error("An idle database connection closed."));
try {
  const attempt = await workLongReport(pool, (input, key) => buildClosedMonth(pool, input, key));
  console.log(attempt.status);
} finally {
  await pool.end();
}
```

The initial five-minute lease renews after two minutes and again two minutes after each reply. Each claim has **30 minutes total**, including the final save. Leave room for database delays. Index the page query for your data and bound the number of payments per order. Paging limits the order count per read. It doesn't limit the size of one order.

If a renewal fails, the worker signals the calculation to stop. Check `key.signal.throwIfAborted()` between reads in your own report. An active query can still finish. Synchronous work can block the timer. PostgreSQL checks the current claim and its expiry before accepting the result. On `lost` or a database error, check the original request with `confirm` before deciding what to do next. Use one worker mode per queue.

## Return 202 from your app

[Connect the three HTTP routes](route.md) to save a request, recover a lost reply and read the result. Each request needs an owner from your application’s authorization check. Use the same identity to filter the source rows. The demo’s fixed owner is only for the local command.

To use your own data, start with [report.mts](report.mts). Change [the input check](input.mjs), its [type](input.d.mts), the query and the calculation together. Only the worker needs your report code. The query sees data at execution time. A retry may see later edits. If you need the original state, save a version or snapshot reference in the approved request. Keep the report read-only. A flagged order is a reason to investigate, never an instruction to refund it.

In a separate Node process, use a `.mjs` file beside `demo.mjs` and your own `pg.Pool` connected to the primary. One pass looks like this.

```js
import { workOne } from "./queue.mjs";
import { buildReport } from "./report.mts";

const attempt = await workOne(pool, (input, key) => buildReport(pool, input, key));
```

Call it again from a supervisor or scheduled job. Back off on `idle` and database errors. An idle pass may mean another worker holds the lease. Check the saved request for its actual status.

## Before using real orders

- Use one report definition per queue. Finish or isolate old jobs before changing its meaning. Use a unique ID within each owner and retain the request while clients may retry.
- Return a text `order_id` for every order. Use a nonempty ID so the report can identify a discrepancy. Return `total_cents` and `refunded_cents` as nonnegative JavaScript safe integers. Each entry in the `charge_cents` array must be a positive safe integer. Use `[]` for no payments.
- Check the values your driver returns before adapting the query. For a 100-cent order, `[20, 80]` balances. Both workers reject `["20", "80"]` and sums outside the safe integer range. If an older worker read amounts as strings, verify its saved totals against the original orders before relying on them.
- Use a restricted database role. Use the default `pg` type parsers. The example needs schema usage, `SELECT`, `INSERT` and `UPDATE` on `primitive_reports.jobs` and read access to the source rows. Keep the tables private. The app enforces ownership. Direct database access can read other accounts.
- Each claim is a short statement in autocommit mode. It skips locked jobs and grants a five-minute lease. Only the current, unexpired claim can save a result. A stopped worker leaves work eligible after expiry. Keep polling for recovery. Three unsuccessful attempts exhaust the job. A later pass marks a final expired claim failed.
- Keep the default calculation well within five minutes. Only the closed-month worker renews. Retries can overlap and there is no retry delay. Use a different design for emails, payments and other effects.
- This sample fits in memory. A result over 64 KiB of JSON fails the attempt. Bound the source query and set a timeout before handling large tables. Keep large files in private storage and authorize downloads separately.

When finished, remove only the disposable database you created for this run and close the sample shell. Keep your real application database separate.
