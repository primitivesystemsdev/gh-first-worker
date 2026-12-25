---
name: typescript-background-worker
description: Use when a developer wants to know whether an existing TypeScript function can run as a first background worker. Covers code review, one disposable local trial with synthetic data, and an optional worker to keep.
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

- For `primitivesystemsdev/gh-first-worker`, keep v1.5.0 (`2cb12b46`), v1.5.1 (`012b0c20`) or v1.5.2. All three run the same worker.
- To match a short ID to v1.5.2, ask before contacting GitHub. Run `gh api repos/primitivesystemsdev/gh-first-worker/git/ref/tags/v1.5.2 --jq .object.sha` and compare the first eight characters. Continue only on a match.
- If the source or version is different or unclear, leave it alone and show the entry. Never remove or replace an extension unless asked.

If the extension is absent, offer the [pinned source](https://github.com/primitivesystemsdev/gh-first-worker/tree/2cb12b4683fd4ad8a8a21a97725c290aacfce2d9) for review and ask before downloading. Installing needs Git and access to GitHub. If `gh` asks for a sign-in, the developer handles it. After installation, the calculation runs offline with no npm install or Primitive account.

```sh
gh extension install primitivesystemsdev/gh-first-worker --pin 2cb12b4683fd4ad8a8a21a97725c290aacfce2d9
```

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

## Check an existing job

For an app request use its authenticated read path. For the local CLI, use the original worker directory, disk, ID and exact input file. Ask for permission before reading a saved request. Run only `confirm` with that ID and file, without printing the input. If that worker has no `confirm`, stop and read its own guide. Never run `init` or `request` to recover a job.

- `succeeded` means the result is saved. Ask before printing it with `result-checked`.
- `pending` may mean a worker is still running. Pickup needs approval for this specific job and proof that no other worker is active.
- `conflict` means the input or job definition differs. Stop, even though the exit code is 0.

## Stop and ask

- The code is untrusted, has external effects or contains a secret. Give the location and never repeat the value.
- A check fails or the answer differs. Leave every file as it is.
- A trial fails or is interrupted. The code may have run, so a second attempt needs new approval. If the tool reports a leftover `gh-first-worker-trial-*` folder, mention it and ask before deleting anything.
- A kept job times out or loses its reply. Run `confirm` before considering another pickup.
