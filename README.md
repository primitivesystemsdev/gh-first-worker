# Add a background worker with GitHub CLI

Where should a 90-second report run if the request times out after 10? [Check before setup](#where-should-a-report-run) with [v1.9.0 or later](#install). This uses a sample and creates no queue.

```sh
gh first-worker where --demo
```

Can a report finish after the app exits? [Try one invoice](#try-one-job) or [test your own TypeScript function](#try-your-function-before-setup). Both use a temporary queue and run offline after installation.

Want a worker ready when the first request arrives? [Start the worker before the request](#start-the-worker-before-the-request).

[Ask a coding agent to try your report](#try-a-report-with-a-coding-agent) or [create a worker in your app](#use-your-own-function). You can also [check that an export stands alone](#check-a-typescript-function-before-setup) without running it.

Lost a reply? [Read the original receipt](#recover-a-saved-request) before starting another job. Already finished a report locally? [Try it as a Primitive job](#try-a-finished-report-as-a-primitive-job) on your machine without uploading it.

Need a file after the terminal closes? [Save a CSV and check the original copy](#save-a-csv).

The SQLite examples need **one machine with persistent local storage**. On separate machines, [try a PostgreSQL report](#check-orders-in-postgresql).

Keep quick work in the request when cancellation is safe. If your worker meets the deadline, keep it. For a serverless app with a temporary filesystem, [check which jobs you can run separately](https://github.com/primitivesystemsdev/examples/blob/main/docs/first-worker.md#choose-where-the-job-runs).

## Install

Use macOS or Linux, [GitHub CLI](https://cli.github.com/) and Node 24.24+ on 24.x or 26.15.1+ on 26.x. Review [the command](gh-first-worker) and [the included files](vendor/README.md).

Check `gh extension list` before changing an existing install. Confirm the source is `primitivesystemsdev/gh-first-worker` and check the pin. GitHub CLI can show a short commit ID such as `d155df1e` for v1.6.0.

- Keep v1.5.0, v1.5.1 or v1.5.2 for a basic trial.
- [Stage, compare and check a preview](#try-a-finished-report-as-a-primitive-job) from `first-job/` with v1.6.0 or later.
- [Start a worker before the request](#start-the-worker-before-the-request) with v1.7.0 or later.
- [Stage from a named worker](#use-your-own-report) such as `first-job-v2/` with v1.8.0 or later.
- [Check where a report can run](#where-should-a-report-run) with v1.9.0 or later.
- [Create a PostgreSQL report](#check-orders-in-postgresql) with v1.10.0 or later.
- [Run a longer report on a closed month](#check-orders-in-postgresql) with v1.11.0 or later.
- [Check a development project](#check-a-45-second-report) and [recover a trial ID](#recover-a-trial-id-after-a-lost-reply) with v1.12.0 or later.
- [Create a CSV worker](#save-a-csv) with v1.13.0 or later.
- [Add a Next.js or TanStack Start route](#nextjs-or-tanstack-start) with v1.14.0 or later.

For a new install, use [v1.14.0](https://github.com/primitivesystemsdev/gh-first-worker/tree/v1.14.0).

```sh
gh extension install primitivesystemsdev/gh-first-worker --pin v1.14.0
gh first-worker --help
```

The download needs GitHub. After that, setup and the SQLite examples work offline without npm or a Primitive account. Running the PostgreSQL report also requires `pg` and a database.

## Where should a report run?

The export must finish after the customer closes the tab. In `gh first-worker where --demo`, the app has no queue yet. The app and worker can both write to the same private directory on one machine’s persistent disk.

Expect `"path":"local_worker"`. Read `reason`, `nextCheck` and `guide` in the JSON reply. The check runs offline and never starts a job. The demo ignores stdin. [Try one invoice](#try-one-job) to test pickup after the caller exits.

What if the disk is temporary? Change just `sharedPrivateDisk` to `false` by piping the seven answers instead.

```sh
printf '%s' '{"existingQueueMeetsDeadline":false,"mayRunInRequest":false,"mayRunInBrowser":false,"sharedPrivateDisk":false,"calculation":"standalone_typescript","jobSize":"small","data":"non_sensitive"}' |
  gh first-worker where
```

Expect `compare_hosted`. A worker you run can poll your database. A hosted Primitive job takes a small JSON snapshot and runs without network access. [Compare a finished calculation locally](#try-a-finished-report-as-a-primitive-job) before choosing. If the calculation needs live data, change `calculation` to `"other"` and retry. Expect `database_queue`.

For your own report, pipe one UTF-8 JSON object up to 4096 bytes with no BOM. Use each key once. Leave out code and customer data. The check can’t inspect your app. Confirm missing facts before choosing.

- Set `existingQueueMeetsDeadline` to `true` to keep a working queue. Use `false` if there is no queue or it misses the deadline.
- Set `mayRunInRequest` to `true` only if the work fits the request budget and can stop with the request. Set `mayRunInBrowser` to `true` only if it can stop with the tab and the code and data are safe to share with the user.
- Use `standalone_typescript` for JSON in and out with no network, files, native dependencies or side effects. Otherwise use `other`.
- Use `small` for up to 256 KiB of input including the wrapper, up to 64 KiB of output and comfortably under an hour per attempt. Otherwise use `large`, or `unknown` if unmeasured.
- Mark `data` as `sensitive` if either input or output is sensitive. Use `unknown` if unsure.

### Check orders in PostgreSQL

Got `database_queue`? If your app and worker can reach the same PostgreSQL primary, try a month-end check for duplicate charges and underpayments. They can run on separate machines.

Using [Next.js or TanStack Start](#nextjs-or-tanstack-start)? Skip to your app’s setup. Otherwise, check that `gh first-worker --help` lists `postgres`. In a fresh private directory, run

```sh
gh first-worker postgres
```

This runs `--init --postgres` from the bundled CLI. It creates `postgres-worker/` without installing anything or connecting to a database. Review the files, then check the HTTP routes offline.

```sh
node --test postgres-worker/server/route.test.mjs
```

To try the report, open `postgres-worker/server/README.md` and follow **From the ZIP** through **Set up the local database**. Skip the download and extraction. Use `pg` and a new disposable local PostgreSQL 17 database. Stop after loading the sample orders.

From `postgres-worker/server/`, run `node demo.mjs submit` once, then `node demo.mjs confirm` in a fresh process. Only start a worker if the reply says `pending`. If it says `succeeded`, read the result with `node demo.mjs status`. For any other reply or error, stop and check the request and database.

**Adapting this to your own orders?** Check that each charge comes back as a number. With PostgreSQL `bigint[]`, the driver can return strings. Earlier workers could join two payments as text and report a false overpayment. The v1.12.2 template stops on those rows. An extension upgrade leaves existing copies untouched. Compare your code with [the current report](vendor/first-worker/examples/postgres-worker/report.mts) and verify any affected totals against the original orders.

Use one worker mode per queue. For live orders, run `node demo.mjs work`. Its single query sees the whole month at one point in time. Keep that calculation well under five minutes.

**Does a closed month take longer?** With v1.11.0 or later, try the paged report in a separate, fresh queue. Only use it once the orders, payments and refunds are fixed. Each page reads a new snapshot, so edits between pages can change the totals. After confirming the request in that queue as `pending`, run

```sh
node demo.mjs work-closed-month
```

The worker renews its lease for up to 30 minutes per attempt, including the final save. The sample fits on one page. With either worker, run `node demo.mjs status` and expect two exceptions among Alice’s five November orders.

#### Next.js or TanStack Start

With v1.14.0 or later, choose one command from your app root. Stop if `postgres-worker/` already exists. If you already sent a report, skip setup and check the original request.

| App | Command | Inactive templates |
| --- | --- | --- |
| [Next.js 16 with a root `app/` directory](https://github.com/primitivesystemsdev/examples/blob/c1dea2ef9af7f901d3c9f58c6ffd218f0d8a417e/examples/next-postgres/README.md) | `gh first-worker postgres --nextjs` | Route, client and button in `postgres-worker/nextjs/` |
| [TanStack Start with `src/routes/`](https://github.com/primitivesystemsdev/examples/blob/87ce10ce4675ed6839a35be0d950fa152965374a/examples/tanstack-postgres/README.md) | `gh first-worker postgres --tanstack` | Route and client in `postgres-worker/tanstack/` |

Both commands create the same worker and leave your app files alone. Review the files, then run `node --test postgres-worker/server/route.test.mjs` offline. Follow the linked guide for your app. Skip its worker download or setup command. Check for conflicting `/reports` routes before copying anything. Keep the pool on the server, verify the session and report permission on every request and check the trusted origin on both POSTs.

For the app demo, stop after loading `demo-orders.sql`. Skip the standalone `submit`, `confirm` and `status` commands. They use the ID `november` and bypass app authentication. Start and check the report in the app. When that request is the only one waiting, run `node demo.mjs work` from `postgres-worker/server/` for the live query.

**Closed the tab after starting November?** Return to the same account and database. Leave the approval box unchecked. In Next.js choose **Check report** for `next-november`. In TanStack Start choose **Check** for `november`. Both demos use `2026-11`. The client calls `orderReport(id, month).confirm()` to read the saved request. For your own report, restore its original ID and month. Never submit again to check.

## Save a CSV

For a new export with sample data, start in a private directory on a local disk that supports hard links. With v1.13.0 or later, create the worker, then review [the files](vendor/first-worker/examples/first-export/) before running them.

```sh
gh first-worker csv
```

From the same directory, run the sample once. Stop on any error.

```sh
cd first-export &&
node --test worker.test.mjs &&
node worker.mjs request november 2026-11 &&
node worker.mjs work november &&
node save-csv.mjs november 2026-11 november.csv
```

Expect `saved` and 100,000 rows. SQLite keeps the finished result. The file is a separate copy.

### Check a saved CSV

Lost a reply? Return to the directory containing the original `first-export.sqlite`. Use your saved ID, month and filename. Never repeat `work-next` to recover a reply. It could start another export.

```sh
node worker.mjs status november
```

Stop on error or a different ID or month. If `pending`, check whether another worker is running. If none is, `node worker.mjs work november` finishes just this request. Check its status again. If `november` for `2026-11` succeeded and you lost the **save** reply, compare the existing file. For an older worker, first check that `node save-csv.mjs --help` lists `--check`.

```sh
node save-csv.mjs --check november 2026-11 november.csv
```

Only `verified` confirms an exact copy of the stored bytes. The check never writes a file or runs a job. If the check fails, leave the file alone.

## Try one job

What if the app saves a request but misses the reply? Run this once after installation.

```sh
gh first-worker demo
```

One process saves three invoice amounts in SQLite and exits. The demo discards the reply, checks the same ID and input from another process, then starts a worker to total the amounts in cents.

```json
{"id":"demo-1","before":"pending","after":"succeeded","result":{"count":3,"total":250},"queue":{"pending":0,"completed":1}}
```

There’s one completed job. The demo runs only the bundled calculation. It ignores standard input and removes its temporary folder before printing the result. Use a writable system temporary directory outside your project. If interrupted, it can leave a `gh-first-worker-demo-*` folder there.

Want to keep the files? [Try the same invoice in two terminals](#try-an-invoice-in-two-terminals) or [run it in VS Code](#try-a-worker-in-vs-code).

## Start the worker before the request

With [v1.7.0 or later](#install), run the invoice sample with a worker already waiting.

```sh
gh first-worker demo --wait
```

The worker starts first and reports that it’s ready. Another process saves `wait-1`, and the demo discards the reply. Once the worker exits, the demo confirms the same ID and input, then checks the result and queue.

```json
{"id":"wait-1","workerReadyBeforeRequest":true,"after":"succeeded","result":{"count":3,"total":250},"queue":{"pending":0,"completed":1}}
```

It follows the same temporary folder rules as [the first demo](#try-one-job) and exits with status 1 if any check fails.

### Run the waiting worker yourself

This optional exercise keeps its files. Use a fresh private directory on a persistent local disk, outside any app and separate from the other invoice examples. Save the printed path and review the files before running them.

```sh
pwd -P &&
gh first-worker invoice &&
cat invoice-worker/report.mts invoice-worker/sample.json invoice-worker/first-job/job.json invoice-worker/first-job/worker.mjs
```

Open a second terminal at the printed path. In the first, start the only worker for this queue.

```sh
node invoice-worker/first-job/worker.mjs serve --max-jobs 1 --idle-timeout-ms 60000
```

It may create an empty queue file. It takes the oldest request and stops after one completed job or one idle minute, counted from its first empty check. The idle limit never interrupts a running calculation.

After `Ready. Press Ctrl-C to stop.` appears, save one request from the second terminal. Use the synthetic `sample.json` unchanged.

```sh
cd invoice-worker &&
node first-job/worker.mjs request wait-1 < sample.json
```

**If the reply is lost, never send the request again.** Confirm the same ID and original bytes from `invoice-worker/`.

```sh
node first-job/worker.mjs confirm wait-1 < sample.json
```

Stop on an error, a conflict or an unknown receipt. On `pending`, let the worker finish and confirm again. If the job is still pending and the worker stopped at the idle limit, make sure no pickup is active before running `serve` again. If the worker failed, check the cause first. On `succeeded`, read the saved result.

```sh
node first-job/worker.mjs result-checked wait-1 < sample.json &&
node first-job/worker.mjs summary
```

Expect `{"count":3,"total":250}` and `{"pending":0,"completed":1}`.

## Try your function before setup

A timesheet report should return 2.5 hours for three entries of 30, 45 and 75 minutes. How do you check that the report still works if the app closes right after saving those entries?

Suppose `src/report.ts` contains this calculation.

```ts
export function buildReport(minutes: number[]) {
  return { hours: minutes.reduce((total, value) => total + value, 0) / 60 };
}
```

**This command runs the file with your local permissions, without a sandbox.** Review the entire file first, including code outside the function, dynamic imports and `require()`. Use a trusted, self-contained calculation and synthetic data. Keep payments, messages, network calls, file access and child processes out of it.

From the directory containing `src/`, run

```sh
printf '%s\n' '[30,45,75]' | gh first-worker try './src/report.ts#buildReport'
```

```json
{"id":"try-1","before":"pending","after":"succeeded","result":{"hours":2.5},"queue":{"pending":0,"completed":1}}
```

The command copies the file as an ES module into a private temporary directory. One process saves the input and exits. A second finds `try-1` pending. A worker runs the calculation once, then a reader checks the saved result. Compare it with the answer you expected.

- Use a regular `.ts` or `.mts` file under the current directory, with no symlinks. Start with `./` and quote the path and export together. Static runtime imports fail the check. Type-only imports work.
- Use one JSON value on standard input. The source, input and JSON result can each be up to 256 KiB. Reading the input and running the worker share a 30-second limit.
- Use a writable system temporary directory outside the project. The command removes its queue and copy of the file before printing the result. An interruption can leave a `gh-first-worker-trial-*` folder there. The command never resumes your app's existing requests.

If the answer matches, [create a worker you can keep](#use-your-own-function). For a CommonJS app, use `.mts` for TypeScript with ESM exports. For a longer job or a module with runtime dependencies, use that editable worker directly.

## Try a report with a coding agent

No report code yet? From the root of a reviewed [v1.13.0 checkout](https://github.com/primitivesystemsdev/gh-first-worker/tree/v1.13.0), try one invoice on macOS or Linux with Node 24.24+ on 24.x or 26.15.1+ on 26.x.

```sh
node ./gh-first-worker demo
```

This runs offline without an extension, plugin or account. Look for `"before":"pending"`, `"after":"succeeded"`, a total of 250 cents and one completed job. The [demo](#try-one-job) and [function trial](#try-your-function-before-setup) remove their temporary queues. To [compare a finished calculation](#try-a-finished-report-as-a-primitive-job), use a completed job whose files you kept.

The [TypeScript worker guide](skills/typescript-background-worker/SKILL.md) in v1.14.0 covers placement, PostgreSQL, Next.js, TanStack Start and lost replies. Already on v1.8.0? You can keep using it for `stage --name`. Preview the guide with GitHub CLI 2.94.0. Preview and installation contact GitHub and may require sign-in.

```sh
gh skill preview primitivesystemsdev/gh-first-worker typescript-background-worker@v1.14.0
```

In a trusted Git project, check `gh skill list` first. If the guide is absent and you want it in Codex, run the following. For Claude Code, replace `codex` with `claude-code` in both commands.

```sh
gh skill install primitivesystemsdev/gh-first-worker typescript-background-worker --pin v1.14.0 --agent codex --scope project
gh skill list --scope project --agent codex --json skillName,version,pinned
```

Look for `typescript-background-worker`, version `v1.14.0` and `"pinned":true`. This adds one Markdown file to the project. The [extension](#install) is separate.

In a new session, substitute your file and export in this request.

> Use typescript-background-worker to check whether buildReport in src/report.ts can finish after the caller exits. Show me the input and expected answer first. Ask before any download, file change or execution. Leave my existing queue alone.

## Will one worker be enough?

Say you have six reports to finish within a minute of each request. Try up to four slots, each running one job at a time.

```sh
gh first-worker size 60000 4 --demo
```

Look for `"firstOnTimeSlots":3`. Even two slots take up to 62 seconds including the wait. Three bring that down to 45 seconds. The simulation runs locally and starts no workers.

Replace the sample with two timings of your own. For example, two 30-second reports arrive five seconds apart.

```sh
printf '0,30000\n5000,30000\n' | gh first-worker size 45000 2
```

The second report takes 55 seconds including the wait on one slot. Two slots meet the 45-second deadline. If `lateEvenWithoutWaiting` is positive, some jobs take longer than the deadline on their own.

For a longer trace, run `gh first-worker size 45000 2 < timings.csv`. Use elapsed arrival time and run time in whole milliseconds, sorted by arrival. Leave out queue wait from run time. Use only those two numbers per row, no header or customer data. Keep it under 256 KiB and at most 10,000 rows.

[Check the assumptions](https://github.com/primitivesystemsdev/examples/blob/fb45144eec3a28daaca860682dd626c4e725a45d/docs/how-many-background-workers.md#before-you-add-workers) before adding capacity. This assumes an empty queue, instant startup and unchanged run times. Load-test with real contention. Keep a single worker on the example SQLite queue.

## Try a worker in VS Code

In a fresh private directory, run

```sh
gh first-worker invoice --vscode
```

Open **invoice-worker** itself in VS Code. The new folder has a small TypeScript report, three invoice amounts and [five tasks](invoice-tasks.json). The command leaves the parent folder’s VS Code settings alone. It doesn’t run your code or save an invoice.

Review `report.mts`, `sample.json`, `first-job/` and `.vscode/tasks.json`. Each task starts Node directly. Use **Tasks: Run Task** in the command palette.

1. **primitive-preview** runs the report with your permissions. Expect `{"count":3,"total":250}` in cents.
2. **primitive-save** queues `editor-demo` using the bytes of `sample.json` on disk. Close the editor and reopen the same folder.
3. **primitive-confirm** checks the ID and input without saving or running anything. This also works if you missed the save reply.
4. On `pending`, make sure no worker is already running it. Choose **primitive-run-saved** to finish just this invoice.
5. On `succeeded`, choose **primitive-read-saved**. The stored answer should match the preview.

Stop on error or `conflict`. A conflict can exit with code 0. Check the folder and the original file, including the final newline. Running Save again in another copy can queue a second invoice.

Already have a worker? Keep the worker with its queue. The plain `invoice` command below creates a separate example without editor tasks. Its demo ID is different.

## Try an invoice in two terminals

In a new private directory outside your app, run the following commands. Save the printed path. Setup stops if `invoice-worker/` already exists.

```sh
pwd -P &&
gh first-worker invoice &&
cat invoice-worker/report.mts invoice-worker/first-job/job.json
```

Check the sample code and generated worker. This invoice is deliberately small. It adds 50, 75 and 125 cents. Save one request and close the terminal.

```sh
cd invoice-worker &&
node first-job/worker.mjs request demo-1 < sample.json
```

**Return to the printed path in a new terminal**, even if the request reply never arrived. Check the original queue and amounts.

```sh
pwd -P &&
cd invoice-worker &&
node first-job/worker.mjs confirm demo-1 < sample.json
```

Read the reply. Stop on an error, a conflict or an unknown receipt. Keep the original folder. If you see `pending` and no other worker is active, finish that one job from inside `invoice-worker/`.

```sh
node first-job/worker.mjs work-checked demo-1 < sample.json
```

When the job succeeds, or if the check already showed `succeeded`, read the result.

```sh
node first-job/worker.mjs result-checked demo-1 < sample.json
node first-job/worker.mjs summary
```

Expect `{"count":3,"total":250}` and `{"pending":0,"completed":1}`. If you lose the worker reply, check again with `confirm`. A timeout can happen after a successful write.

## Recover a saved request

For `first-export/`, [check the saved CSV](#check-a-saved-csv) instead.

After a lost reply, open a terminal in the original app directory on the same disk. For the invoice sample that's `invoice-worker/`. Use the trusted worker that accepted the request. **If you don't know which one, stop.** Two folders can hold the same ID and input with different answers.

For `demo-1` and the original bytes in `sample.json`, choose one read. Use your actual ID and file for your own job.

| Worker that took the request | Check the receipt without running the job |
| --- | --- |
| `first-job/` | `node first-job/worker.mjs confirm demo-1 < sample.json` |
| `first-job-v2/` | `node first-job-v2/worker.mjs confirm demo-1 < sample.json` |

- On `succeeded`, replace `confirm` with `result-checked` in the same command to read the answer.
- On `pending`, another worker may be running. Check before approving any pickup.
- On an error, unknown receipt or `conflict`, stop. A conflict exits with code 0. Don't resubmit or switch folders.

## Try a finished report as a Primitive job

Will your report give the same answer as a self-contained Primitive job? With [v1.6.0 or later](#install), `stage` copies a completed local job into a new folder. `compare` runs that copy on your machine and checks the answer. Neither command uploads anything or installs npm packages.

Already have a result from `first-job-v2/`? [Select the named worker](#use-your-own-report) and skip the default example below.

Create the invoice sample in a new private directory. If you finished `demo-1` in [two terminals](#try-an-invoice-in-two-terminals), return to that `invoice-worker/` and skip to `stage`.

```sh
gh first-worker invoice &&
cd invoice-worker &&
cat report.mts sample.json first-job/job.json
```

**Review these files and `first-job/worker.mjs` before continuing.** The remaining steps run local code with your permissions, without a sandbox. Use only code you trust and synthetic data. Stay in `invoice-worker/` and leave `sample.json` unchanged.

Save one request.

```sh
node first-job/worker.mjs request demo-1 < sample.json
```

If the receipt goes missing, [check it first](#recover-a-saved-request). Only on `pending`, with no other worker active, finish that job.

```sh
node first-job/worker.mjs work-checked demo-1 < sample.json
```

Once it succeeds, stage it as `measure`. This runs your local worker's `confirm` command to check the completed job, then writes `review/`. It doesn't run the report. If `review/` exists, choose an unused name.

```sh
gh first-worker stage demo-1 measure review < sample.json &&
cat review/package.json review/comparison.json review/jobs/*
```

Stop if staging fails. **Read every staged file before the next command.** It runs the staged TypeScript with your permissions, also without a sandbox.

```sh
gh first-worker compare review < sample.json
```

```json
{"mode":"local","matchesSavedResult":true,"job":"measure"}
```

This means the local copy matched the saved answer for the same input and job revision. The comparison leaves the original queue alone. There was no upload or hosted run.

### Use your own report

- [Confirm the original worker](#recover-a-saved-request) before you stage. The example above selects `first-job/`. A temporary `gh first-worker try` run leaves no result to stage.
- For an existing `first-job-v2/`, check that the `stage` usage line in `gh first-worker --help` shows `--name`. If it doesn't, stop. Use `gh first-worker stage demo-1 measure review --name v2 < sample.json` **instead of** the default command. Check that it reports `first-job-v2/`.
- Review the files, then use `gh first-worker compare review < sample.json` for either choice. It checks the staged copy against the saved digest. A match can't tell you whether you chose the intended queue. Only `stage` accepts `--name`.
- Keep the calculation in one self-contained `.ts` or `.mts` file. Use `.mts` in a CommonJS app. The input can be a plain JSON object, a list of numbers or a list of matching records. The saved answer can be up to 64 KiB.
- For more than the default 30 seconds, put `--timeout-seconds N` last in both commands. Use the same whole number from 30 to 3600 each time.
- Keep the staged folder private and out of Git.

### Check a saved preview

This step is optional and separate from the local comparison. You need the separate verified CLI to make the `validate` and `deploy --dry-run` JSON files. This extension doesn't include it. [Follow the preview guide](https://github.com/primitivesystemsdev/examples/blob/ac934b0f76a28ca259d6515a854e907b6d9fcb95/docs/first-worker.md#take-the-finished-calculation-to-a-serverless-app), then check the saved files against `review/`. Here both JSON files are in the current directory. Use their actual paths if you saved them elsewhere.

```sh
gh first-worker check-preview review validate.json preview.json
```

The check stays offline. It never runs the staged code or asks you to sign in. Add `--max-credit-micro-usd LIMIT` to check the saved estimates for one attempt against a limit in whole micro-USD. For a timeout above 30 seconds, add both `--timeout-seconds N` and the credit limit, in that order.

A passing check never authorizes an upload, deployment, run or spend.

### Check a 45-second report

`gh first-worker try` has a 30-second limit and removes its temporary queue. Use a [worker you keep](#use-your-own-function). From the original app directory, [confirm](#recover-a-saved-request) that `report-1` succeeded in `first-job/` with the unchanged synthetic `sample.json`.

The local worker’s `--timeout-ms` doesn’t carry over. Allow 120 seconds for the staged job. Stay in one Bash or Zsh session and stop on any error.

```sh
umask 077
scratch=$(mktemp -d "$HOME/report.XXXXXXXX") &&
stage="$scratch/review" &&
gh first-worker stage report-1 measure "$stage" --timeout-seconds 120 < sample.json &&
cat "$stage/package.json" "$stage/comparison.json" "$stage/jobs/"*
```

Read every file. Only compare if you trust the code to run with your permissions.

```sh
gh first-worker compare "$stage" --timeout-seconds 120 < sample.json
```

Expect `"mode":"local"` and `"matchesSavedResult":true`. Already matched at 120 seconds? Continue with your original `$stage` and `$scratch`.

The three extension commands work without npm. The [terminal guide](https://github.com/primitivesystemsdev/examples/blob/ded779248d47419053f8e49f3ee4078be7e85056/examples/bring-a-job/TERMINAL.md) links to a separate eight-file ZIP. Follow its steps with npm and the verified CLI to save the offline `validate` and `deploy --dry-run` output.

```sh
gh first-worker check-preview "$stage" "$scratch/validate.json" "$scratch/preview.json" --timeout-seconds 120 --max-credit-micro-usd 18000
```

Expect 180 reserved seconds for one attempt. The 18,000 micro-USD limit checks saved estimates only. It can’t cap spending.

For a hosted check, keep the same request ID, input and stage. The default login lacks deploy permission. Follow the [upload profile steps](https://github.com/primitivesystemsdev/examples/blob/ded779248d47419053f8e49f3ee4078be7e85056/examples/bring-a-job/TERMINAL.md#check-the-destination-before-you-deploy) to confirm your development project and save a **fresh** preview in `$records/preview.json`. With v1.12.0 or later, check where it would go before you upload. Use the ID from development Settings.

```sh
gh first-worker check-preview "$stage" "$scratch/validate.json" "$records/preview.json" --timeout-seconds 120 --max-credit-micro-usd 18000 --development-project "${JOBS_PROJECT_ID:?}"
```

This checks the saved plan ID format, project, URL and development environment offline. It can't tell you whether the plan has expired. Stop on any error. Ask before uploading the bundle and setting the active version. Ask separately before sending input or spending workspace credit.

### Recover a trial ID after a lost reply

Use this only with the [terminal helper](https://github.com/primitivesystemsdev/examples/blob/ded779248d47419053f8e49f3ee4078be7e85056/examples/bring-a-job/TERMINAL.md) and its original private records on the same machine and user account. Wait for the writer to stop. Set `records` to the original absolute path outside Git, without symlinks. Never use a backup to decide whether to submit.

```sh
gh first-worker inspect-trial "$records"
```

In v1.12.0 and later this reads the local ledger without a key, SDK or network connection. If it finds an accepted receipt, it prints the saved run ID and exits zero. Keep the ID private. The hosted result is still `unverified`.

For `prepared`, `unknown` or unreadable records it exits 1. Keep the files. [Read the original run](https://github.com/primitivesystemsdev/examples/blob/ded779248d47419053f8e49f3ee4078be7e85056/examples/bring-a-job/TERMINAL.md#read-the-original-records) or check Runs in your project. Don't submit again to find out what happened.

## Check a TypeScript function before setup

From the app root, try the export you want to queue.

```sh
gh first-worker check './src/report.ts#buildReport'
```

This reads a single `.ts` or `.mts` file and links the named export as an ES module. It creates no files and never runs your module. You'll see a SHA-256 digest on success. Node may print an experimental VM modules warning.

If the check reports a runtime import, the function depends on another file, package or built-in. That's fine for a local worker with those dependencies available. To try the calculation as a single file, move the computation into its own module and keep the data fetching in your app. Use `import type` for types.

After `init`, run `gh first-worker check` without a path to compare the file with the digest in `first-job/job.json`. If it changed, keep the original code with its queue and use a fresh directory for the new trial. Passing the check tells you the export links. You still need to check that it's a function, review any `require()` or dynamic imports and try a sample input.

## Use your own function

From the package that owns the function, choose **one** setup command. The entry file must be a regular `.ts`, `.mts` or `.mjs` file in the project with a named export. Quote the argument and include `./`.

| If you want to | Run |
| --- | --- |
| Queue an existing calculation | `gh first-worker init './src/report.ts#buildReport'` |
| Mount the queue separately on one host | `gh first-worker init './src/report.ts#buildReport' --separate-state` |
| Try an editable stock forecast and a sample HTTP handler | `gh first-worker forecast` |

For your own function, read `first-job/README.md` and `first-job/job.json`. With separate state, follow the one-time setup there for a new volume. Keep the original queue on restarts. The forecast creates `forecast-worker/` with its own sample, job and `route-demo.mjs`.

Your function gets one JSON input and returns a JSON result. Review its imports and top-level code before running the generated commands. Only the entry file is pinned. The worker runs your code with normal Node permissions. Keep it safe to repeat after an interruption.

Use the generated `first-job/route.mjs` from your app to return HTTP 202. Check the signed-in owner and what they approved before accepting work. Keep the app and worker on the same private disk. An interrupted request needs a status check against the same job ID and input.

After a job succeeds, you can [try it as a Primitive job](#try-a-finished-report-as-a-primitive-job) without uploading it.

## Development

[Primitive Systems](https://primitivesystems.dev/) maintains this extension and the [first-worker source](https://github.com/primitivesystemsdev/examples/tree/main/examples/first-worker-package). From a checkout, check the included files and run the tests without a network connection.

```sh
shasum -a 256 -c vendor/SHA256SUMS &&
node --test extension.test.mjs staging.test.mjs
```

To remove the installed command, use `gh extension remove first-worker`. Projects you created and their queues stay in place.
