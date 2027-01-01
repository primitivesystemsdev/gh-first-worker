# Which exports missed 24 seconds?

[Replaying a queue](../../README.md#replay-a-timing-log) estimates what might fit. This report uses the wait and run times your app actually recorded. It saves a CSV you can verify after closing the terminal.

**Already started?** Keep the original folder, queue and `late-input.json`. [Check the request](#reopen-the-report) before doing anything else.

## Start one report

Use a private folder on persistent local disk, macOS or Linux, Bash or Zsh and Node 24.24+ on 24.x or 26.15.1+ on 26.x. Review [late-exports.mts](late-exports.mts) and [timings.ndjson](timings.ndjson) and copy those two files into that folder. Use [First Worker v1.38.0](../../README.md#install). With a reviewed checkout you can replace `gh first-worker` throughout with `node '/absolute/path/to/gh-first-worker'`. No server or account is needed.

For your own data, replace the sample log before starting. Keep only `arrivedAtMs`, `startedAtMs` and `finishedAtMs` for each completed attempt. Use one JSON object per line, whole nonnegative milliseconds on one clock, a positive run time up to one day, and no IDs or customer data. Keep the file under 256 KiB and at most 1,000 lines. Missing or unfinished jobs won't appear.

Run each line separately and stop on errors. Keep the path from `pwd -P`. Skip the generated `demo-1` exercise. The first command after `pwd` creates `late-input.json` and refuses to overwrite it. Check the generated files before running them.

```sh
pwd -P
node late-exports.mts 24000 < timings.ndjson
gh first-worker init './late-exports.mts#lateExports' --name late
node first-job-late/worker.mjs check-module
```

Only after `loaded`, save once. Expect `pending`. You can now close the terminal.

```sh
node first-job-late/worker.mjs request late-1 --input-file late-input.json
```

## Reopen the report

Return to the original directory and disk. Stop on uncertainty, conflict or error.

```sh
gh first-worker confirm late-1 late-input.json --name late
```

Only if `pending` and no worker is running, finish this request. Repeat the confirmation after pickup or a lost reply.

```sh
node first-job-late/worker.mjs work-checked late-1 --input-file late-input.json
```

Once `succeeded`, run the first line only if you haven't attempted a save. To check an existing file, run only the second line. Expect `verified`.

```sh
node first-job-late/save-text.mjs late-1 late-input.json late.csv
gh first-worker check-text late-1 late-input.json late.csv --name late
```

The sample produces this file. Line numbers refer to the original log.

```csv
line,wait_ms,run_ms,total_ms,late_by_ms
3,7000,18000,25000,1000
4,0,25000,25000,1000
```

Line 3 waited seven seconds before an 18-second run. Line 4 missed the deadline even with zero wait. More slots alone can't fix that run. A finish exactly at the deadline counts as on time. These four synthetic attempts can't tell you how many workers to deploy.
