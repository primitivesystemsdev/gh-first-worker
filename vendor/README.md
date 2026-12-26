# Where the worker comes from

The 27 files in [first-worker](first-worker/) are the setup code, entry check, placement check, timing replay, offline job staging and comparison, preview check, templates, worker with job and idle limits, and license from [@primitivesystemsdev/first-worker 0.32.0](https://www.npmjs.com/package/@primitivesystemsdev/first-worker/v/0.32.0). Keeping them here lets you use the extension without a package manager. Each file matches its entry in the published archive byte for byte.

Use [gh-first-worker](../gh-first-worker) to check where a report can run, try a waiting worker, replay timings, check a function, create a project or compare a finished calculation with a local copy of a Primitive job. This subset omits the standalone CLI’s other modes, including its hosted demo. Some printed guides mention additional commands available through the full package.

## Check against the published package

[Download the archive](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.32.0.tgz) as `first-worker-0.32.0.tgz` into a new temporary directory. The SHA-256 is `d3fec53628260e8734064a5e1f60ed0202c817909fa5868021c336318c370043`. Compare it with a trusted copy before unpacking. From this repository's root, set `archive` to the absolute path to that file, then run the following commands in Bash.

```bash
(
set -eo pipefail
test -n "$archive"
printf '%s  %s\n' d3fec53628260e8734064a5e1f60ed0202c817909fa5868021c336318c370043 "$archive" | shasum -a 256 -c -
shasum -a 256 -c vendor/SHA256SUMS
while read -r digest file; do
  tar -xOf "$archive" "package/${file#vendor/first-worker/}" | cmp - "$file"
done < vendor/SHA256SUMS
)
```

When changing versions, refresh the files from a reviewed package, update [the checksums](SHA256SUMS) and rerun the [extension tests](../extension.test.mjs) on both Node versions.
