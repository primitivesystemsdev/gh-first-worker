# Add a background worker with GitHub CLI

Can a report finish after the app exits? [Try one invoice](#try-one-job) or [test your own TypeScript function](#try-your-function-before-setup). Both use a temporary queue and run offline after [installation](#install).

```sh
gh first-worker demo
```

[Ask a coding agent to try your report](#try-a-report-with-a-coding-agent) or [create a worker in your app](#use-your-own-function). You can also [check that an export stands alone](#check-a-typescript-function-before-setup) without running it.

Use this on **one machine with persistent local storage**. Keep quick work in the request. If you already have a worker that meets the deadline, keep it. For a serverless app with a temporary filesystem, [check which jobs you can run separately](https://github.com/primitivesystemsdev/examples/blob/main/docs/first-worker.md#choose-where-the-job-runs).

## Install

Use macOS or Linux, [GitHub CLI](https://cli.github.com/) and Node 24.24+ on 24.x or 26.15.1+ on 26.x. Review [the command](gh-first-worker) and [the included files](vendor/README.md).

Check `gh extension list`. For `primitivesystemsdev/gh-first-worker`, keep v1.5.0, v1.5.1 or v1.5.2. GitHub CLI may show [a short commit ID](skills/typescript-background-worker/SKILL.md#check-the-tools) in place of the version. Check any other source and pin before changing it.

For a new install, use the [v1.5.0 commit](https://github.com/primitivesystemsdev/gh-first-worker/tree/2cb12b4683fd4ad8a8a21a97725c290aacfce2d9). The command and worker are identical in all three versions.

```sh
gh extension install primitivesystemsdev/gh-first-worker --pin 2cb12b4683fd4ad8a8a21a97725c290aacfce2d9
gh first-worker --help
```

The download needs GitHub. After that you can create and run the examples offline. No npm install or Primitive account required.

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

Can the report work outside the app? The [TypeScript background worker skill](skills/typescript-background-worker/SKILL.md) walks through a code review, a sample with a known answer and one temporary worker. It can also help you keep a worker on a persistent disk.

With GitHub CLI 2.94.0, preview the guide first.

```sh
gh skill preview primitivesystemsdev/gh-first-worker typescript-background-worker@v1.5.2
```

In a trusted Git project, check `gh skill list` for an existing copy. To add the guide to Codex, use the command below. For Claude Code, replace `codex` with `claude-code`. Installing the guide adds one Markdown file to the project. The [extension](#install) is a separate install.

```sh
gh skill install primitivesystemsdev/gh-first-worker typescript-background-worker --pin v1.5.2 --agent codex --scope project
```

Verify the install from the same project.

```sh
gh skill list --scope project --agent codex --json skillName,version,pinned
```

Look for `typescript-background-worker`, version `v1.5.2` and `"pinned":true`. With GitHub CLI 2.94.0, installing with `@v1.5.2` selects the release. Use `--pin` to keep it during updates.

Start a new session in that project and try this request with your file and export.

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

## Development

[Primitive Systems](https://primitivesystems.dev/) maintains this extension and the [first-worker source](https://github.com/primitivesystemsdev/examples/tree/main/examples/first-worker-package). From a checkout, check the included files and run the tests without a network connection.

```sh
shasum -a 256 -c vendor/SHA256SUMS &&
node --test extension.test.mjs
```

To remove the installed command, use `gh extension remove first-worker`. Projects you created and their queues stay in place.
