# Run your own PostgreSQL report after the request ends

A customer asks for overdue bills. The answer needs current rows and takes 90 seconds. Return a receipt after PostgreSQL saves the request. Run the query in a separate Node process that can reach the same primary. This example uses your database and a worker you run.

**Did a deployment stop partway through?** [Compare the stopped worker with the original](#check-a-worker-after-an-interrupted-deploy) before running any command from that folder.

**Already submitted or unsure?** Keep the original worker folder, database, owner, ID and input. [Check the request](#check-the-request) before starting work. A missing reply can hide a committed write.

## Try a query

Use Node 24.24+ on 24.x or 26.15.1+ on 26.x, npm 11 and PostgreSQL 17. Only use trusted, self-contained TypeScript and synthetic data for this trial. Don't put credentials in the module. The worker runs your code with its own permissions.

If you already have a generated `postgres-worker/`, skip setup. Otherwise start in an empty private folder. Save this as `bills.mts`. Alice has two overdue bills. A paid bill and one due exactly on the cutoff don't count.

```ts
type DB = {
  query(sql: string, values: string[]): Promise<{ rows: Record<string, unknown>[] }>
}

export async function buildReport(db: DB, job: { owner: string, input: unknown }) {
  const { owner, input } = job
  if (!input || typeof input !== "object" || Object.keys(input).length !== 1 ||
      !("before" in input) || typeof input.before !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(input.before)) {
    throw new Error("Expected a cutoff date")
  }
  const { rows } = await db.query(
    `SELECT count(*)::int AS overdue
       FROM public.sample_bills
      WHERE owner = $1 AND due < $2::date AND NOT paid`,
    [owner, input.before],
  )
  return rows[0]
}
```

Run the First Worker CLI from your local installation with the following arguments. You can also use `node /absolute/path/to/examples/first-worker.mjs` from the examples repository in place of `primitive-first-worker`.

```sh
primitive-first-worker --init --postgres --report './bills.mts#buildReport'
```

Setup copies one module into `postgres-worker/server/query.mts`. It does not install packages, load your code or connect to PostgreSQL. Keep the generated folder intact. A different source file's contents or named export selects another schema. Installing the same bytes and export twice points at the same schema in the same database.

## Check a worker after an interrupted deploy

Stop pickup, automatic restarts and writes from that copy. Keep the files, logs and database. A partial update can leave an old queue beside a new query. In a local 0.56.0 test, the revised worker included bills due **on** the cutoff and saved three against a request that should have counted two. The request still said `succeeded`.

Find the approved artifact for the **original** request. Use its database, schema, module bytes, export, owner, ID and input. If the artifact is missing, you can generate a reference in an empty private folder with the original CLI version, source bytes and export. Run only the [generation step](#try-a-query) there. Skip installation of database dependencies, SQL, submission and pickup.

In Bash or Zsh, set `reference` and `installed` to the absolute paths of the two separate `postgres-worker` folders. Compare the stopped files without loading the query or opening the database.

```sh
(
  test -d "${reference:?}" && test -d "${installed:?}" &&
    ! test "$reference" -ef "$installed" || exit 1
  for name in check-job-input.mjs server/job.json server/query.mts server/queue.mjs \
    server/queue.d.mts server/schema.sql server/report.mjs server/read.mjs \
    server/demo.mjs server/service.mjs
  do
    test -f "$reference/$name" && test -f "$installed/$name" &&
      cmp -s "$reference/$name" "$installed/$name" || {
        printf 'Stop and check %s against the original.\n' "$name" >&2
        exit 1
      }
  done
  printf 'Generated files match. Check the pool and database separately.\n'
)
```

If anything differs or the reference is uncertain, leave pickup paused. Restore a complete approved copy for each revision. Review the pool settings and target primary separately. Keep the original schema. [Confirm the request](#check-the-request) from the clean copy without submitting again.

A file match can't tell you which code ran earlier. Review any results produced during the change against the original business rule and records. Restoring the files won't correct a saved result. Keep the original receipt and investigate before using that result or approving new work.

## Prepare a disposable database

From the parent of `postgres-worker/`, review `server/job.json`, the code and SQL in that worker. The first command imports the module, including any top-level code. Expect `loaded` and the schema in `job.json`. The second command installs the PostgreSQL driver.

```sh
node postgres-worker/server/report.mjs &&
npm install --prefix ./postgres-worker --ignore-scripts --no-audit --no-fund
```

Use a fresh, disposable local database called `primitive_worker_demo`. Set `PGHOST` to the absolute directory of your local socket or the literal loopback address. Use the same connection settings in every shell. Check `psql` and Node point at the same server. Don't use an existing application database for this trial.

```sh
export PGHOST=127.0.0.1 PGDATABASE=primitive_worker_demo
createdb "$PGDATABASE" &&
psql -X -v ON_ERROR_STOP=1 -f postgres-worker/server/schema.sql &&
psql -X -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE public.sample_bills (owner text NOT NULL, due date NOT NULL, paid boolean NOT NULL);
INSERT INTO public.sample_bills VALUES
  ('alice', '2026-10-11', false),
  ('alice', '2026-11-30', false),
  ('alice', '2026-12-01', false),
  ('alice', '2026-11-10', true),
  ('bob',   '2026-11-18', false);
SQL
```

Stop on any error. Never drop an existing schema to make setup pass. For the sample, put `{"before":"2026-12-01"}` in a new `sample.json` beside `postgres-worker/`. Save one request.

```sh
node postgres-worker/server/demo.mjs submit due-1 alice < sample.json
```

Expect `pending`. Close the terminal.

## Check the request

From the same parent with the same database settings, confirm the original input. These commands use the synthetic owners in the local demo.

```sh
node postgres-worker/server/demo.mjs confirm due-1 alice < sample.json
```

For `succeeded`, read the result. For `conflict` (exit 3), `missing` (exit 4), `failed` or an error, stop and check the original request. Never infer approval for a new request from a missing reply.

For `pending` with no worker running, start one pass. It takes the oldest eligible request in this report's queue. Check your own request again even if the process reported success.

```sh
node postgres-worker/server/service.mjs --once
node postgres-worker/server/demo.mjs confirm due-1 alice < sample.json
```

Expect `{"status":"succeeded","result":{"overdue":2}}` for the sample. Check the same ID as Bob.

```sh
node postgres-worker/server/demo.mjs status due-1 bob
```

Expect `{"status":"missing"}` and exit 4. Bob has a bill, but he hasn't requested this report. The demo accepts literal owners for local testing only.

## Use your own tables

- Keep the query module self-contained. Use a relative path such as `./src/bills.mts#buildReport`, a regular UTF-8 file up to 256 KiB and a named function. Use Node's erasable TypeScript syntax and no top-level await. Avoid imports from the app. Only this file is copied. Review the generated code before starting the worker.
- The function receives `db` and `{ owner, id, input }`. Validate the input and bind the owner from the job in **every** query. Never let the caller choose an owner through the input. Await each parameterized `SELECT`. Return at most 64 KiB of ordinary JSON. Use strings for exact decimals and large integers.
- With the default `pg` parsers, a PostgreSQL `date` becomes a JavaScript `Date`. Returning it directly fails the JSON check. For a calendar date, select `to_char(min(opened_on), 'YYYY-MM-DD') AS oldest`. A plain `count(*)` comes back as a string. Keep it exact or cast to `integer` only for counts within its range.
- The report uses a repeatable read, read-only transaction. It sees data at execution time. A retry can see newer rows. Keep side effects out of the calculation. Use a single primary connection per report, direct or session pooled. Allow up to 120 seconds per statement and 150 seconds per transaction. Don't use transaction pooling or depend on a database timeout to stop JavaScript.
- Apply the reviewed `server/schema.sql` once to an unused schema under your normal migration process. Keep it private. Give the service a dedicated, restricted `pg.Pool` configured for the same primary, with access to the queue and only the app tables it needs to read. Replace the local-only `server/pool.mjs` in your deployment. Use finite connection and query timeouts, verified TLS for remote access and your normal secret management. The service closes its pool on shutdown.
- In your server, import `submit`, `confirm` and `status` from `server/queue.mjs`. Use a separate application pool with the default pg type parsers and autocommit. Check the signed-in user's access on every call. Validate the exact input shape before `submit(pool, { owner, id, input })`. Keep the same ID for the same approved request. Send HTTP 202 only after a confirmed pending save. Use `confirm(pool, { owner, id, input })` to recover a lost response. Only use `status(pool, { owner, id })` after confirming the request. Recheck access before returning results.
- Run `node postgres-worker/server/service.mjs` in its own supervised process for continuous pickup. A pass claims one request for five minutes. Failed calculations can run up to three times. Don't use the separate month-end demo's `--closed-month` option. For changed logic generate a new worker in a fresh directory. Keep the old worker, schema and authorization checks for existing IDs.
