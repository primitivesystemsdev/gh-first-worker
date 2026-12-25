---
name: typescript-background-worker
description: Use when a developer wants to try a TypeScript background worker, move a function out of a request, check a job after a lost reply or compare a finished calculation before choosing a serverless host. Covers code review and a local trial with synthetic data.
license: MIT
---

# Try a TypeScript function as a background worker

## Pick the path

- **New candidate.** Nobody has queued work for this function. Follow the steps below.
- **Existing approved job.** Skip the trial and go to [Check an existing job](#check-an-existing-job). A trial has its own queue and can say nothing about a saved request.
- **No change needed.** Leave fast work in the request, and leave a worker that meets its deadline in place.

## Check the tools

This skill installs instructions. On macOS or Linux, check `node --version` for 24.24+ on 24.x or 26.15.1+ on 26.x. With permission to check the separate extension, run `gh extension list`. GitHub CLI may need a sign-in to list extensions.

Check the source and version. GitHub CLI can print a short commit ID even for an install by tag.

- For `primitivesystemsdev/gh-first-worker`, keep v1.5.0 (`2cb12b46`), v1.5.1 (`012b0c20`), v1.5.2 (`73da2fdb`), v1.6.0 (`d155df1e`) or v1.7.0. All five support the trial and the worker to keep. `stage`, `compare` and `check-preview` need v1.6.0 or v1.7.0. `demo --wait` and the `--max-jobs` and `--idle-timeout-ms` options in generated workers need v1.7.0.
- To match a short ID to v1.7.0, ask before contacting GitHub. Run `gh api repos/primitivesystemsdev/gh-first-worker/git/ref/tags/v1.7.0 --jq .object.sha` and compare the first eight characters. Treat it as v1.7.0 only on a match.
- If the source or version is different or unclear, leave it alone and show the entry. Never remove or replace an extension unless asked.

If the extension is absent, offer the [v1.7.0 source](https://github.com/primitivesystemsdev/gh-first-worker/tree/v1.7.0) for review and ask before downloading. Installing needs Git and access to GitHub. If `gh` asks for a sign-in, the developer handles it. After installation, the calculation runs offline with no npm install or Primitive account.

```sh
gh extension install primitivesystemsdev/gh-first-worker --pin v1.7.0
```

## Try a waiting worker first

If there is no saved job, offer this optional demo before asking for the developer's code. It needs v1.7.0. Keep an older install as it is and skip this step. Run the demo only after the developer agrees.

```sh
gh first-worker demo --wait
```

The demo starts a worker in a private temporary folder, then saves one synthetic invoice from another process. Expect `"workerReadyBeforeRequest":true`, `"after":"succeeded"` and a total of 250. It uses its own queue and cannot check an existing request. If it fails, stop and ask before another run. Creating a worker to keep and launching it are two separate decisions for the operator, who starts it themselves. The [walkthrough](https://github.com/primitivesystemsdev/gh-first-worker/blob/v1.7.0/README.md#start-the-worker-before-the-request) covers a generated worker that takes the oldest request in its queue and stops after one completed job or an idle minute.

## Review the function

`try` executes the whole module with the developer's local permissions and no sandbox. Read the entire file, including top-level code, `import()` and `require()`. It qualifies when all of these hold.

- The developer trusts the code, and it lives in one regular `.ts` or `.mts` file under the current directory with no symlinks. Only `import type` is allowed as a static import.
- The named export takes one plain JSON value and returns plain JSON. Source, input and result are each at most 256 KiB.
- It is a repeatable calculation with no files, network, environment variables, subprocesses, logging or other external effects. If data fetching is mixed in, suggest moving the calculation to its own file and ask before editing.
- The sample finishes well within 30 seconds, which includes startup.

## Choose a sample with a known answer

Invent a small input and work out the answer by hand before running anything. Never copy production data or secrets. Here, 30, 45 and 75 minutes total 150 minutes, or 2.5 hours. A sum this quick belongs inline in a real app and appears here because the answer is easy to verify. To follow along, ask before saving this example as `src/report.ts` in a new private scratch directory. Use an ES module package or use `.mts` in each step if the package is CommonJS.

```ts
export function buildReport(minutes: number[]) {
  return { hours: minutes.reduce((total, value) => total + value, 0) / 60 };
}
```

## Check, then try once

From the directory containing `src/`, run `gh first-worker check './src/report.ts#buildReport'`. It links the export without running it or creating files. Your review still has to establish that the code is safe and the export is a function.

Use a writable system temporary directory outside the project. Show the developer the file, export, sample, expected answer and command below. For their function, substitute the reviewed file, export and synthetic input throughout. Run it once after they approve, with the file unchanged since review.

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

Offer this after a matching trial. It needs one machine where the app and worker share a private persistent disk. A serverless function's temporary filesystem can lose the queue. The trial ran an `.mts` copy, so a CommonJS package needs an `.mts` entry before setup. Stop before setup if `first-job/` or `sample.json` exists, including a symlink. With approval to create `first-job/`, run `gh first-worker init './src/report.ts#buildReport'` from the same directory. Setup runs no project code.

Review `first-job/` together and ignore the hosted sample in the printed steps. Then ask before the next block, which creates `sample.json`, imports the module and saves one request. `check-module` runs top-level code with the shell's environment, so use a shell without secrets.

```sh
test ! -e sample.json && test ! -L sample.json &&
  (set -C && printf '%s\n' '[30,45,75]' > sample.json) &&
  node first-job/worker.mjs check-module &&
  node first-job/worker.mjs request demo-1 < sample.json
```

Stop on anything other than `pending`. To check the synthetic request in a fresh process, run `node first-job/worker.mjs confirm demo-1 < sample.json`. This reads the queue without running the job. Expect `{"id":"demo-1","status":"pending"}`. Make sure no other worker is active, then get approval to run this one job.

```sh
node first-job/worker.mjs work-checked demo-1 --timeout-ms 30000 < sample.json &&
  node first-job/worker.mjs result-checked demo-1 < sample.json
```

The last line should be `{"hours":2.5}`, now saved in `first-job/requests.sqlite`. Finish pending jobs before editing the function, because the worker rejects a changed entry file.

## Try a finished report as a Primitive job

Use this only if the developer wants to test the calculation locally before choosing a host for a serverless app. A tiny calculation can stay in the request, and infrastructure that already works can stay in place.

Confirm all of these first.

- The extension is v1.6.0 or v1.7.0. If an older version is installed, show it and stop unless the developer asks to change it.
- The synthetic `demo-1` succeeded in `first-job/` with the expected answer. The temporary `try-1` left no saved result to compare.
- The function is still a repeatable calculation in one `.ts` or `.mts` file. The source, `sample.json` and `first-job/` are unchanged.
- The sample is small and synthetic. Use a flat JSON object, a list of numbers or a list of matching records. The saved answer fits in 64 KiB.
- `review` does not exist, even as a symlink. If it does, stop and leave it alone.

Have the developer review the source, `first-job/worker.mjs` and `sample.json`, then ask to create the private `review/` folder. `stage` runs `first-job/worker.mjs confirm` with local permissions. It copies the calculation without running it.

```sh
gh first-worker stage demo-1 measure review < sample.json
```

Stop if staging fails. Otherwise read `review/package.json`, `review/comparison.json` and all three files under `review/jobs/`. Keep the folder out of Git. Show the developer what you found and ask before the next command, which runs the staged code with local permissions and no sandbox.

```sh
gh first-worker compare review < sample.json
```

Expect exactly this output.

```json
{"mode":"local","matchesSavedResult":true,"job":"measure"}
```

The extension works offline and never deploys the job. The code it runs still has local permissions.

Stop here and report the result. A match shows that the staged code returns the saved answer for this sample on this machine. It does not test a hosted run or the app's access control. If the developer wants to continue, offer the [serverless preview guide](https://github.com/primitivesystemsdev/examples/blob/ac934b0f76a28ca259d6515a854e907b6d9fcb95/docs/first-worker.md#take-the-finished-calculation-to-a-serverless-app). A preview needs separate approval.

## Check an existing job

For an app request use its authenticated read path. For the local CLI, use the original worker directory, disk, ID and exact input file. Ask for permission before reading a saved request. Run only `confirm` with that ID and file, without printing the input. If that worker has no `confirm`, stop and read its own guide. Never run `init` or `request` to recover a job.

- `succeeded` means the result is saved. Ask before printing it with `result-checked`.
- `pending` may mean a worker is still running. Pickup needs approval for this specific job and proof that no other worker is active.
- `conflict` means the input or job definition differs. Stop, even though the exit code is 0.

## Stop and ask

- The code is untrusted, has external effects or contains a secret. Give the location and never repeat the value.
- A check fails or the answer differs. Leave every file as it is.
- A trial fails or is interrupted. The code may have run, so a second attempt needs new approval. If the tool reports a leftover `gh-first-worker-trial-*` folder, mention it and ask before deleting anything.
- `stage` or `compare` fails or is interrupted. Keep `review/` as it is and ask before another attempt or a new folder.
- A kept job times out or loses its reply. Run `confirm` before considering another pickup.
