# Where the worker comes from

The 25 files in [first-worker](first-worker/) are the setup code, entry check, timing replay, offline job staging and comparison, preview check, templates and license from [@primitivesystemsdev/first-worker 0.27.0](https://www.npmjs.com/package/@primitivesystemsdev/first-worker/v/0.27.0). Keeping them here lets you use the extension without a package manager. The files match the [source snapshot](https://github.com/primitivesystemsdev/examples/tree/ac934b0f76a28ca259d6515a854e907b6d9fcb95) byte for byte.

Use [gh-first-worker](../gh-first-worker) to replay timings, check a function, create a project or compare a finished calculation with a local copy of a Primitive job. This subset omits the standalone CLI’s other modes, including its hosted demo. Some printed guides mention additional commands available through the full package.

## Check against the published package

[Download the archive](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.27.0.tgz) as `first-worker-0.27.0.tgz` into a new temporary directory. The SHA-256 is `d63e98972a9fa5f202ab5c784b2c6568b89cbe7eceacf18e29dcd25d2c461176`. Compare it with a trusted copy before unpacking. From this repository's root, set `archive` to the absolute path to that file, then run the following commands in Bash.

```bash
(
set -eo pipefail
test -n "$archive"
printf '%s  %s\n' d63e98972a9fa5f202ab5c784b2c6568b89cbe7eceacf18e29dcd25d2c461176 "$archive" | shasum -a 256 -c -
shasum -a 256 -c vendor/SHA256SUMS
while read -r digest file; do
  tar -xOf "$archive" "package/${file#vendor/first-worker/}" | cmp - "$file"
done < vendor/SHA256SUMS
)
```

When changing versions, refresh the files from a reviewed package, update [the checksums](SHA256SUMS) and rerun the [extension tests](../extension.test.mjs) on both Node versions.
