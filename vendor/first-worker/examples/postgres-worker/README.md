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
- Use a restricted database role. Use the default `pg` type parsers. The example needs schema usage, `SELECT`, `INSERT` and `UPDATE` on `primitive_reports.jobs` and read access to the source rows. Keep the tables private. The app enforces ownership. Direct database access can read other accounts.
- Each claim is a short statement in autocommit mode. It skips locked jobs and grants a five-minute lease. Only the current, unexpired claim can save a result. A stopped worker leaves work eligible after expiry. Keep polling for recovery. Three unsuccessful attempts exhaust the job. A later pass marks a final expired claim failed.
- Size the calculation to finish well within five minutes. Retries can overlap. Use a different design for emails, payments and other effects. The example has no heartbeat or retry delay.
- This sample fits in memory. A result over 64 KiB of JSON fails the attempt. Bound the source query and set a timeout before handling large tables. Keep large files in private storage and authorize downloads separately.

When finished, remove only the disposable database you created for this run and close the sample shell. Keep your real application database separate.
