---
name: typescript-background-worker
description: Use when a developer wants to choose where a TypeScript report runs, try a background worker, move a function out of a request, check a job after a lost reply or compare a finished calculation before choosing a serverless host. Covers code review and a local trial with synthetic data.
license: MIT
---

# Try a TypeScript function as a background worker

## Pick the path

- **Stock forecast.** [Check the original forecast](https://github.com/primitivesystemsdev/gh-first-worker/blob/v1.25.2/README.md#check-a-stock-forecast) before setup. In the original `forecast-worker/`, use `node route-demo.mjs read` for `route-demo-1` or `node first-job/worker.mjs confirm demo-1 < sample.json` for the terminal sample. Stop if the ID, input or folder is uncertain. Never save again or run a worker to check.
- **First report, no worker chosen.** [Check where it can run](#where-can-the-report-run) before considering setup.
- **CSV from a TypeScript function.** [Try a sample file and verify the saved CSV](#save-a-csv-from-a-function) without shell redirection.
- **New monthly CSV sample on one persistent disk.** With v1.13.0+ and permission, run `gh first-worker csv` in a private folder with no `first-export/` entry. [Review the November example](https://github.com/primitivesystemsdev/gh-first-worker/blob/v1.13.0/README.md#save-a-csv) before running it. For a saved export, [check the original file](#check-an-existing-job) instead.
- **Query against live PostgreSQL rows.** [Check the database and the original request first](#where-can-the-report-run). A new query needs a separate worker.
- **New report with local imports.** [Try it in the app](#try-a-report-with-local-imports) after reviewing the dependencies.
- **New job.** No request saved yet? Start below.
- **Lost hosted reply.** [Check the original terminal records](#check-a-development-preview-or-find-a-lost-reply). Never submit again to recover an ID.
- **Existing month-end report in Next.js or TanStack Start.** In the original app, restore the same account, ID and month. Use `orderReport(id, month).confirm()` before looking up the ID alone. Never repeat `saveOnce()` to recover a reply.
- **Restored files.** If `requests.sqlite` or `first-export.sqlite` is missing, stop. Keep any `-journal`, `-wal` and `-shm` files and find a consistent backup. Upgrades leave existing workers unchanged.
- **Existing local request or lost reply.** [Read the original receipt](#check-an-existing-job) first. Ask which folder saved it before reading. Never guess between `first-job/` and `first-job-v2/`. Skip setup, submission and demos.
- **No change needed.** Keep fast, cancellable work inline. Keep a worker that meets the deadline.

## Check the tools

This guide installs no worker. On macOS or Linux, check `node --version` for 24.24+ on 24.x or 26.15.1+ on 26.x. Ask before `gh extension list`. GitHub CLI may require sign-in. Keep any reviewed `primitivesystemsdev/gh-first-worker` install that supports the step.

| Version | Added support |
| --- | --- |
| v1.5.0 (`2cb12b46`), v1.5.1 (`012b0c20`), v1.5.2 (`73da2fdb`) | Trial and setup |
| v1.6.0 (`d155df1e`) | `stage`, `compare`, `check-preview` |
| v1.7.0 (`c5898314`) | `demo --wait`, worker `--max-jobs` and `--idle-timeout-ms` |
| v1.8.0 (`ae1c3ab5`) | `stage --name` for existing workers |
| v1.9.0 (`dc652674`) | `where` and `where --demo` |
| v1.10.0 (`0773a17a`) | Offline `postgres` setup |
| v1.11.0 (`4ad8d59f`) | PostgreSQL `work-closed-month` |
| v1.12.0 (`159bc267`) | `check-preview --development-project` and `inspect-trial` |
| v1.12.1 (`a06b4039`) | Updated setup and recovery guide |
| v1.12.2 (`b5b98da4`) | PostgreSQL amount checks before saving |
| v1.13.0 (`c12b080f`) | SQLite `csv` export worker |
| v1.14.0 | `postgres --tanstack` and `postgres --nextjs` |
| v1.15.0 (`4dd877d2`) | `trial-settings` for local matches and saved estimates |
| v1.16.0 (`5701a76f`) | Stage lists of short strings or booleans |
| v1.17.0 (`a7135b4f`) | Keep `/reports` and use `/api/reports` for the worker |
| v1.18.0 (`4444d6a5`) | `save-text.mjs` for a finished string |
| v1.19.0 (`13c222c7`) | `check-text` against the saved request |
| v1.20.0 (`53a0a09e`) | Stage a flat record field alongside a list |
| v1.21.0 | `try --input-file` |
| v1.22.0 | `--init --from` with an unused `--name` |
| v1.23.0 | `try --timeout-ms` |
| v1.24.0 | `postgres --report` for your own query |
| v1.25.0 | Next.js bills link at setup |
| v1.25.1 | Custom query workers check schema before pickup |
| v1.25.2 | Forecast stage and compare instructions |
| v1.26.0 | `try-app` for local imports with explicit approval |
| v1.27.0 | `try-app` with `--timing` after `--run-trusted` |
| v1.27.1 (`325436a3`) | Exact saved answer check for terminal trials |
| v1.27.2 (`9e839c5d`) | Guide for keeping reviewed trial input |
| v1.27.3 (`b57da521`) | Worker imports for Next.js `src/app/` |
| v1.27.4 (`ec5332c6`) | VS Code guide checks `editor-demo` |
| v1.27.5 (`f35f019b`) | Stage standalone files and compare a direct path |
| v1.27.6 | Check the answer and charge after a lost trial reply |

Ask before using GitHub to match a short ID to a full commit, e.g. `gh api repos/primitivesystemsdev/gh-first-worker/commits/v1.27.6 --jq .sha`. If unsure of source or version, show the entry and stop. Never remove or replace an extension unless asked.

If absent, offer the [v1.27.6 source](https://github.com/primitivesystemsdev/gh-first-worker/tree/v1.27.6) for review. Ask before downloading. Installation needs Git and GitHub. Leave sign-in to the developer. No npm install or Primitive account needed.

```sh
gh extension install primitivesystemsdev/gh-first-worker --pin v1.27.6
```

## Where can the report run?

If a report must finish after the tab closes, ask whether it needs live data and whether the app and worker share private, persistent local disk. Keep a queue that meets the deadline. Ask about missing facts before suggesting a host.

[Check the extension](#check-the-tools) first. Keep older installs and skip this command there. With v1.9.0 or later, offer `gh first-worker where --demo` for a synthetic report. Expect `local_worker` for the sample. Ask before running commands.

For the actual decision, review the seven answers in `gh first-worker --help` with the developer. Pipe only those answers to `gh first-worker where`. Never include code or records. Use [the field definitions](https://github.com/primitivesystemsdev/gh-first-worker/blob/v1.13.0/README.md#where-should-a-report-run) with permission to contact GitHub.

Explain the reason and next check. For `compare_hosted`, compare a worker polling the app database with a standalone Primitive job. Stop after the comparison unless the developer asks to proceed. Uploading code or data needs separate approval.

**Interrupted custom report deployment?** Stop before using that copy. Keep pickup and writes paused. [Compare the stopped files](https://github.com/primitivesystemsdev/gh-first-worker/blob/v1.25.2/vendor/first-worker/examples/postgres-report/README.md#check-a-worker-after-an-interrupted-deploy) with the approved original. Upgrading the extension doesn't change existing workers. Older loaders can print `loaded` even with the wrong queue. Preserve the database and review results saved during the change.

For a report already sent from a PostgreSQL app, skip setup. Confirm the original ID and input on the same account, database and queue. For `--report`, use the app’s authenticated `confirm(pool, { owner, id, input })` path. Never change paths or submit again to check.

**Own query on live rows.** If both processes can reach the same PostgreSQL primary, check for v1.25.1 or later and `postgres --report` in help. With approval, from a private folder with no `postgres-worker/`, use `gh first-worker postgres --report './bills.mts#buildReport'` with the developer's reviewed, self-contained module and export. Setup only copies files. Stop and review `postgres-worker/README.md` and the saved copy. The separate loader executes top-level code. Skip the monthly templates below.

For the [Next.js overdue bills example](https://github.com/primitivesystemsdev/examples/blob/87eb60ac64c47c136470b936711100a8bfb60eb0/examples/next-postgres/bills/README.md), keep the generated worker at the app root. The actions require a saved `YYYY-MM-DD` cutoff and a numeric count. After a lost reply, use only `checkBills(id)` on the original approved statement.

For `database_queue`, ask if the app and worker can reach the same PostgreSQL primary. If so, check that `gh first-worker --help` lists `postgres`. Skip it on older versions. With approval, choose one setup.

- For a [Next.js 16 app with `app/` or `src/app/`](https://github.com/primitivesystemsdev/examples/blob/ade6ee557c8b85df53ae5c99b7c29c8910f79c9a/examples/next-postgres/README.md#add-one-app-router-route), use `gh first-worker postgres --nextjs`.
- For a [TanStack Start app with `src/routes/`](https://github.com/primitivesystemsdev/examples/blob/503fce7264a70ebcbb3bd9dbe4972d5ca449b528/examples/tanstack-postgres/README.md), use `gh first-worker postgres --tanstack`.
- For the standalone demo, run `gh first-worker postgres` in a fresh private folder.

The app options require v1.14.0+ and a matching flag in help. Run only from the app root with no `postgres-worker/` entry. Use the generated templates and skip the linked guide’s npm setup command. Leave the templates inactive until the developer reviews route conflicts, server-side authorization and trusted origin checks.

If `/reports` is taken, use v1.17.0+ for a fresh setup only. Check that `/api/reports` and its children are free. Follow **Keep an existing reports page** in `postgres-worker/server/route.md`. Pass the app client’s `reportPath` to the handler. Stop if the export is missing.

**Using Next.js with `src/app/`?** Stop if both layouts exist. Keep `postgres-worker/` at the package root. Use `src/app/` and `src/lib/`. Never create a root `app/`. Use the final worker import printed by v1.27.3 or later. For older output, choose one route first, then add one extra `../` only to the worker import.

Review `postgres-worker/server/README.md` and the generated files. Offer `node --test postgres-worker/server/route.test.mjs` for an offline route check. Stop there. Installing `pg` and running the report against a disposable local PostgreSQL 17 database are separate decisions.

Before adapting the query, check the values returned by the driver. Each amount must be a safe integer in cents. A `bigint[]` column can return strings. The v1.12.2 template rejects these. An older copy may have counted two installments as a single number. Check existing totals against the original orders. Leave existing code and results intact unless the developer approves a change.

For the app demo, use only the **From the ZIP** shell block for the driver, then set up the test database through `demo-orders.sql` only. Save and check in the app. Leave the box unchecked to read after a lost reply. Next.js uses **Check report** with `next-november`. TanStack Start uses **Check** with `november`. Both examples use `2026-11`. The terminal demo bypasses app authorization and uses `november`. Its success can hide a pending Next.js request. For the live query, run `node demo.mjs work` in `postgres-worker/server/` only when the app confirms the demo is pending and it’s the only job waiting.

For the disposable terminal demo only, follow the generated guide if the developer asks to run the report. From `postgres-worker/server/`, run `node demo.mjs confirm` after submission. Only start a worker on `pending`. Use `node demo.mjs work` for live orders. It reads them in one query.

For a longer report, check whether the generated guide includes `node demo.mjs work-closed-month`. Each page sees its own snapshot. Offer this command only when the orders, payments and refunds are fixed and the request is confirmed as `pending` in a separate queue for that mode. Check the result in the app. Only the standalone terminal demo uses `node demo.mjs status`.

## Try a waiting worker first

If there is no saved job, offer this optional demo before asking for the developer's code. It needs v1.7.0 or later. Keep an older install as it is and skip this step. Run the demo only after the developer agrees.

```sh
gh first-worker demo --wait
```

The demo starts a worker before saving one synthetic invoice in another process. Expect `"workerReadyBeforeRequest":true`, `"after":"succeeded"` and a total of 250. Its temporary queue cannot check a saved request. Ask before any retry. The operator decides separately whether to create and start a persistent worker. The [walkthrough](https://github.com/primitivesystemsdev/gh-first-worker/blob/c5898314fbe5a21f2b78366edaea517e7485e34d/README.md#start-the-worker-before-the-request) uses the oldest job in the queue and stops after one job or an idle minute.

## Try a report with local imports

For new work on v1.26.0 or later, check that help lists `try-app`. Use it instead of the single-file steps below for a pure report that imports a helper. Work from the app package with a regular `.ts` or `.mts` entry and one synthetic JSON sample. Use explicit extensions Node can load. Ask before reading files or running commands.

```sh
gh first-worker try-app './src/report.ts#buildReport' < sample.json
```

Expect `"mode":"review"`. Only the entry is hashed. Types, imports and exports remain unchecked. Review every file that can run, including top-level code. Require trusted, repeatable code without logging, secrets or external effects. Show the developer the sample, expected answer, command and timeout. Get explicit approval before running the current code once with local permissions.

If timing would help, check for v1.27.0 or later and `--timing` in the help. Include `--timing` right after `--run-trusted` in the command you show for approval. It measures the same call.

```sh
gh first-worker try-app './src/report.ts#buildReport' --run-trusted --timeout-ms 120000 < sample.json
```

Expect `"mode":"temporary"`, `"after":"succeeded"` and the agreed result. Stop on errors or uncertainty. Never use this trial to recover a job. It removes its own temporary queue. Keep any interrupted `.first-worker-try-*` directory private. For a new saved request, [keep a worker if asked](#keep-a-worker-if-asked).

With `--timing`, `calculationMs` includes waits inside the function. It excludes startup, imports and saving the answer. A fast calculation inside a slow request is a reason to measure the rest of the route before adding a worker. One sample can’t tell you how it performs under load.

## Review the function

`try` executes the whole module with the developer's local permissions and no sandbox. Read the entire file, including top-level code, `import()` and `require()`. It qualifies when all of these hold.

- The developer trusts the code, and it lives in one regular `.ts` or `.mts` file under the current directory with no symlinks. Only `import type` is allowed as a static import.
- The named export takes one plain JSON value and returns plain JSON. Source, input and result are each at most 256 KiB.
- It is a repeatable calculation with no files, network, environment variables, subprocesses, logging or other external effects. If data fetching is mixed in, suggest moving the calculation to its own file and ask before editing.
- The sample finishes well within the shared 30-second default, or the developer approves a separate calculation limit. Check the `try` lines in `gh first-worker --help` for `--timeout-ms` before offering a longer trial. Older versions need a persistent worker for a longer job.

## Choose a sample with a known answer

Invent a small input and work out the answer by hand before running anything. Never copy production data or secrets. Here, 30, 45 and 75 minutes total 150 minutes, or 2.5 hours. A sum this quick belongs inline in a real app and appears here because the answer is easy to verify. To follow along, ask before saving this example as `src/report.ts` in a new private scratch directory. Use an ES module package or use `.mts` in each step if the package is CommonJS.

```ts
export function buildReport(minutes: number[]) {
  return { hours: minutes.reduce((total, value) => total + value, 0) / 60 };
}
```

## Check, then try once

From the directory containing `src/`, run `gh first-worker check './src/report.ts#buildReport'`. It links the export without running it or creating files. Your review still has to establish that the code is safe and the export is a function.

If the developer needs a saved result for staging, skip the temporary trial and [use a persistent worker](#keep-a-worker-if-asked).

Use a writable system temporary directory outside the project. Show the developer the file, export, sample, expected answer and command below. For their function, substitute the reviewed file, export and synthetic input throughout. For a reviewed 90-second calculation on v1.23.0 or later, include `--timeout-ms 120000` immediately after the quoted export, before any `--input-file`. The limit includes worker startup. Other steps still share 30 seconds. Run the selected command once after approval, with the file unchanged since review. Stop on a timeout.

```sh
printf '%s\n' '[30,45,75]' | gh first-worker try './src/report.ts#buildReport'
```

```json
{"id":"try-1","before":"pending","after":"succeeded","result":{"hours":2.5},"queue":{"pending":0,"completed":1}}
```

Compare `result` with the expected answer. Report what the trial showed and what it left untested.

- **Survived.** The request outlived the process that saved it. Its receipt was discarded, and another process found the same ID and input `pending`.
- **Result.** A separate reader returned the saved answer. State whether it matched.
- **Gone.** The temporary queue, code copy and saved result were removed. Only the printed line remains.
- **Untested.** Reboots, crashes during the calculation, production load and access control.

## Keep a worker if asked

Use this only for new work on one machine with shared private persistent disk. A serverless function’s temporary storage can lose the queue. Stop if a save is uncertain or `first-job` exists, including a dangling symlink. Never follow a `sample.json` symlink. If `sample.json` exists, proceed only with the unchanged regular file from a reviewed, successful `try-app` trial here. Never overwrite it.

Ask before creating `first-job/`. Run `gh first-worker init './src/report.ts#buildReport'` in the same package with the reviewed entry and export. Use `.mts` for ESM in a CommonJS package. Setup runs no project code.

If a trial worked but `check-module` failed, check the nearest `package.json`. For any prior request, keep the original worker and check that request first. Only for a separate calculation with approval, use a reviewed `.mts` copy and an unused label. On v1.22.0+, `gh first-worker --init --from './src/report.mts#buildReport' --name v2` creates `first-job-v2/`. On v1.16.0+ the equivalent is `gh first-worker init './src/report.mts#buildReport' --name v2`. Keep `--separate-state` last if requested. A new worker has no earlier receipts.

Keep the trial input. For a fresh file, ask before writing approved synthetic data to `sample.json`. Use this only for a **new timesheet sample**.

```sh
test ! -e sample.json && test ! -L sample.json &&
  (set -C && printf '%s\n' '[30,45,75]' > sample.json)
```

Review `first-job/`, the input and all imports. Ignore the hosted sample. Ask before importing the module and saving once. `check-module` runs top-level code. Use a shell without secrets.

```sh
test -f sample.json && test ! -L sample.json &&
  node first-job/worker.mjs check-module &&
  node first-job/worker.mjs request demo-1 < sample.json
```

Even after a lost reply, use `node first-job/worker.mjs confirm demo-1 < sample.json` in the original package. This only reads. Never repeat the save to check. Expect `{"id":"demo-1","status":"pending"}`. For any other outcome, [check the original job](#check-an-existing-job). Only on `pending` with no worker active, get approval to run this one job. For a reviewed 90-second report, replace `30000` with `120000`. Trial limits don’t carry over.

```sh
node first-job/worker.mjs work-checked demo-1 --timeout-ms 30000 < sample.json &&
  node first-job/worker.mjs result-checked demo-1 < sample.json
```

For the timesheet, the last line should be `{"hours":2.5}`, now saved in `first-job/requests.sqlite`. Finish pending jobs before editing the entry or its imports. The worker checks only the entry digest.

## Save a CSV from a function

Already saved or unsure? Skip setup. For this example's named worker, jump to **Check the request** below. For any other worker, [check the original](#check-an-existing-job).

For a fresh trial, use the two files from [Agent Skill Exchange](https://github.com/agentskillexchange/skills/blob/f014a89b68acc0982a5ca2374252f3cd0b06124d/skills/recover-a-node-csv-export-after-a-lost-reply/SKILL.md#prepare-a-small-export) before its npm step, or ask to create them in a new private directory on persistent local disk. Stay there. Skip npm and the separate monthly export.

`sample.json` contains `[90,225,200,335]` followed by LF. If starting from scratch, save this equivalent function as `report.mts`.

```ts
export function slowRequests(times: number[]) {
  const slow = times.flatMap((ms, i) => ms > 200 ? [`${i + 1},${ms}`] : [])
  return ["request,ms", ...slow, ""].join("\n")
}
```

[Review the function](#review-the-function) and sample. Ask before running code or writing files. Run commands separately and stop on errors. Use v1.20.0 or later for this example. Run `check` first. Offer the temporary trial only on v1.21.0 or later when `gh first-worker --help` lists `try` with `--input-file`. Otherwise skip to **Keep the file** only if the developer wants a persistent worker.

```sh
gh first-worker check './report.mts#slowRequests'
```

For the optional trial with file input, run

```sh
gh first-worker try './report.mts#slowRequests' --input-file sample.json
```

Expect `request,ms`, `2,225` and `4,335`, each followed by LF. Stop on a mismatch. The temporary trial ignores stdin and removes its queue.

**Keep the file.** For a new request only, confirm the disk supports hard links and there is no `first-job-latency/` or `slow.csv` entry. Get approval for setup.

```sh
gh first-worker init './report.mts#slowRequests' --name latency
```

Review the new worker and ask before saving once. Skip the printed `demo-1` exercise.

```sh
node first-job-latency/worker.mjs request report-1 --input-file sample.json
```

**Check the request.** In a new terminal or after a lost reply, check from the same directory. Never repeat the request.

```sh
node first-job-latency/worker.mjs confirm report-1 --input-file sample.json
```

Only on `pending`, with no active worker and approval to run, finish this request. Skip to saving on `succeeded`. Stop on any other status, including `conflict` with exit code zero.

```sh
node first-job-latency/worker.mjs work-checked report-1 --input-file sample.json
```

On success, ask before saving a new file. Skip this step if the file exists or the save reply was lost.

```sh
node first-job-latency/save-text.mjs report-1 sample.json slow.csv
```

Check the original file without writing. For this sample, expect `verified`, 23 bytes and SHA-256 `6363a0812c20478c56475b511436393d194ec13c6f9947d77f973919b247ef8c`. On failure, leave the files unchanged.

```sh
gh first-worker check-text report-1 sample.json slow.csv --name latency
```

## Try a finished report as a Primitive job

Use this only if the developer wants to test the calculation locally before choosing a host for a serverless app. A tiny calculation can stay in the request, and infrastructure that already works can stay in place.

Before staging, confirm all of these.

- The operator identified the original worker and disk. `first-job/` and `first-job-v2/` can both hold `demo-1` with identical input and different answers. **Stop if the folder is uncertain.**
- [Confirm](#check-an-existing-job) shows `succeeded` for the reviewed synthetic sample in that queue. The temporary `try-1` left no saved result.
- The source, worker and original `sample.json` are unchanged. The function is a repeatable calculation in one `.ts` or `.mts` file. Use a JSON object or a list of numbers or matching flat records. For lists of strings or booleans, require v1.16.0 or later and keep the original bytes. Each list needs 1–1,000 values of one type. Strings must be 1–100 UTF-16 code units. The result fits in 64 KiB.
- `review` does not exist, even as a symlink. If it does, leave it alone and stop.

For a named worker, check the `stage` usage line in `gh first-worker --help`. If `--name` is missing, stop. Never drop the name. Despite an outdated setup note in v1.8.0, `stage` accepts `--name`. Starting in v1.16.0, `init` also accepts `--name LABEL` for a new worker. Never initialize to recover an existing request. Omit `--name` for `compare`.

Review the source, selected `worker.mjs` and input together. Ask before creating a private `review/`. Staging runs that worker's `confirm` locally and copies the calculation without running it. Choose **one** command from the app root.

| Confirmed folder | Minimum extension | Command for this example |
| --- | --- | --- |
| `first-job/` | v1.6.0 | `gh first-worker stage demo-1 measure review < sample.json` |
| `first-job-v2/` | v1.8.0 | `gh first-worker stage demo-1 measure review --name v2 < sample.json` |

Stop if staging fails or reports the wrong folder. Otherwise read `review/package.json`, `review/comparison.json` and all three files under `review/jobs/`. Keep it out of Git. The same `compare` command checks the staged copy against its digest without opening either queue. Show the developer what you found and ask before the next command, which runs the staged code with local permissions and no sandbox.

```sh
gh first-worker compare review < sample.json
```

Expect exactly this output.

```json
{"mode":"local","matchesSavedResult":true,"job":"measure"}
```

The comparison stays local. It never deploys the job. In v1.17.0+, check the JSON for `hostedTrialIssue` even on exit 0. If present, stop before building or uploading. The local answer matched, but a null result or a file reference cannot be verified by this trial. Keep the original result and worker intact.

Stop here and report the result. A match shows that the staged code returns the saved answer for this sample on this machine. It does not test a hosted run or the app's access control. If the developer wants to continue, offer the [serverless preview guide](https://github.com/primitivesystemsdev/examples/blob/ac934b0f76a28ca259d6515a854e907b6d9fcb95/docs/first-worker.md#take-the-finished-calculation-to-a-serverless-app). A preview needs separate approval.

## Check a development preview or find a lost reply

**Lost terminal reply.** Skip setup, deployment and submission. With permission, wait for the writer to stop. Run `gh first-worker inspect-trial "$records"` (v1.12.0+) against the original folder on the same machine and account. No backups. Keep files and IDs private. Never ask for keys in chat.

- Exit 1 (prepared, unknown or unreadable). If a submission was possible, check Runs in the original project.
- Exit 0 recovers a local ID. [Read the original records](https://github.com/primitivesystemsdev/examples/blob/584603196e431185ba590f1e30b059a1bc8ad0ae/examples/bring-a-job/TERMINAL.md#read-the-original-records) with the verified helper and that project’s development Read key. Only `matched` confirms the answer. Check `verifiedCostMicroUsd` even on `different`. If absent, check Runs. Never count the hold as a charge.

After a local match, ask before opening the [settings walkthrough](https://github.com/primitivesystemsdev/gh-first-worker/blob/v1.27.6/README.md#check-the-trial-settings). If an upload reply is missing, check the active version first. Keep the original stage, input, saved answer and both offline previews. With permission, use the walkthrough’s variables and the operator’s own credit limit. Use v1.27.1+ for the terminal helper and set `trial` to its verified path. Keep the exact `result-checked` output. For Next.js only, use `trial=''` with v1.15.0+.

```sh
: "${trial?Set trial to the helper path or an empty string for Next.js}" &&
gh first-worker trial-settings "${scratch:?}" "${records:?}" "${input_file:?}" --max-credit-micro-usd "${max_credit:?}" ${trial:+--terminal}
```

The Next.js trial allows 30 to 120 seconds. Never submit from both. Verify the job name, timeout and estimate, then stop.

With v1.12.0+ and separate permission, `check-preview` can check a saved development destination offline. Keep `--development-project` last, using the project ID confirmed by the operator. The default login lacks deploy permission. A match cannot confirm plan expiry or authorize an upload, activation or spending.

## Check an existing job

For the CSV sample, ask before reading the original `first-export/` directory. Never repeat `work-next` to recover a reply. Use the original ID, for example `node worker.mjs status november`. Stop on an error or a different ID or month. If pending, check for another worker. When none is running, ask before finishing just this request with `node worker.mjs work november`. For a lost file receipt after success, check `node save-csv.mjs --help`. If it lists `--check`, use the original details, for example `node save-csv.mjs --check november 2026-11 november.csv`. Only `verified` confirms the saved bytes. Leave the file alone.

For an app request, use its authenticated read path. For a local request, ask the operator for the original trusted folder, disk, ID and exact input file. Stop if any are unknown. Another queue can return a different job. Never run `init`, `prepare-state` or `request` to recover a receipt.

Review the selected worker and ask before reading. From the original app root in a new terminal, use **only the matching command**. Substitute the saved ID and input file for `demo-1` and `sample.json`. Keep the input private.

- `first-job/` → `node first-job/worker.mjs confirm demo-1 < sample.json`
- `first-job-v2/` → `node first-job-v2/worker.mjs confirm demo-1 < sample.json`

Read the status before any next step. If the worker lacks `confirm`, stop and consult its guide.

- `succeeded` means the result is saved. Ask before displaying it. Replace only `confirm` with `result-checked` in the same command.
- `pending` may mean a worker is running. Pickup needs approval for this job and proof that no other worker is active.
- Stop on errors, unknown receipts or `conflict`. A conflict exits with code 0. Never try a different ID or queue.

For a successful local function that returned a string, ask before writing a copy. Confirm the exact input file and an unused `.csv` or `.txt` name in the app root. Review `save-text.mjs` in the **same** worker. For the `first-job-v2/` example only, run `node first-job-v2/save-text.mjs demo-1 sample.json report.csv`. Never switch folders, redirect `result-checked` or run setup to obtain the helper. If it's missing or saving fails, stop. On `saved`, report the file's byte count and SHA-256 without displaying the contents. Keep it out of Git.

If a save lost its reply or the file already exists, leave it in place. With v1.19.0 or later use `gh first-worker check-text demo-1 sample.json report.csv --name v2` for that named worker. Omit `--name v2` for `first-job/`. Use the original ID, input and filename in the same trusted app directory. Only `verified` confirms a byte match. If the extension rejects the worker or the check fails, keep all files and stop. Never submit a replacement request.

## Stop and ask

- The code is untrusted, has external effects or contains a secret. Give the location and never repeat the value.
- A check fails or the answer differs. Leave every file as it is.
- A trial fails or is interrupted. The code may have run, so a second attempt needs new approval. If the tool reports a leftover `gh-first-worker-trial-*` folder, mention it and ask before deleting anything.
- `stage` or `compare` fails or is interrupted. Keep `review/` as it is and ask before another attempt or a new folder.
- A kept job times out or loses its reply. Run `confirm` before considering another pickup.
