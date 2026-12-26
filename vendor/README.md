# Where the worker comes from

The 25 files in [first-worker](first-worker/) are the setup code, entry check, timing replay, offline job staging and comparison, preview check, templates, worker with job and idle limits, and license from [@primitivesystemsdev/first-worker 0.30.0](https://www.npmjs.com/package/@primitivesystemsdev/first-worker/v/0.30.0). Keeping them here lets you use the extension without a package manager. The files match the [source snapshot](https://github.com/primitivesystemsdev/examples/tree/7672d9c8c9a6efc592c01f73a30b8b2e7a8d1f2a) byte for byte.

Use [gh-first-worker](../gh-first-worker) to try a waiting worker, replay timings, check a function, create a project or compare a finished calculation with a local copy of a Primitive job. This subset omits the standalone CLI’s other modes, including its hosted demo. Some printed guides mention additional commands available through the full package.

## Check against the published package

[Download the archive](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.30.0.tgz) as `first-worker-0.30.0.tgz` into a new temporary directory. The SHA-256 is `d118ac026647a268fcb3bf2ea143073afb16ef4b76202dda45df729c6f396c34`. Compare it with a trusted copy before unpacking. From this repository's root, set `archive` to the absolute path to that file, then run the following commands in Bash.

```bash
(
set -eo pipefail
test -n "$archive"
printf '%s  %s\n' d118ac026647a268fcb3bf2ea143073afb16ef4b76202dda45df729c6f396c34 "$archive" | shasum -a 256 -c -
shasum -a 256 -c vendor/SHA256SUMS
while read -r digest file; do
  tar -xOf "$archive" "package/${file#vendor/first-worker/}" | cmp - "$file"
done < vendor/SHA256SUMS
)
```

When changing versions, refresh the files from a reviewed package, update [the checksums](SHA256SUMS) and rerun the [extension tests](../extension.test.mjs) on both Node versions.
