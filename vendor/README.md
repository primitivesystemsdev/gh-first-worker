# Where the worker comes from

The 53 files in [first-worker](first-worker/) include the setup code, SQLite CSV and invoice workers, PostgreSQL example with Next.js and TanStack Start templates, checks, timing replay, job staging and comparison tools, and license from the `@primitivesystemsdev/first-worker` 0.45.0 archive. Keeping them here lets you use the extension without a package manager. Each file matches its entry in the archive byte for byte.

Use [gh-first-worker](../gh-first-worker) to check where a report can run, try a waiting worker, replay timings, check a function, create a project or compare a finished calculation with a local copy of a Primitive job. This subset omits the standalone CLI’s other modes, including its hosted demo. Some printed guides mention additional commands available through the full package.

## Check against the package

Use the reviewed archive or, after publication, [download it](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.45.0.tgz) as `first-worker-0.45.0.tgz` into a new temporary directory. The SHA-256 is `6b62a454a9c61542a279718a667758b987a6033971e2dc781203ed26dc15d743`. Compare it with a trusted copy before unpacking. From this repository's root, set `archive` to the absolute path to that file, then run the following commands in Bash.

```bash
(
set -eo pipefail
test -n "$archive"
printf '%s  %s\n' 6b62a454a9c61542a279718a667758b987a6033971e2dc781203ed26dc15d743 "$archive" | shasum -a 256 -c -
shasum -a 256 -c vendor/SHA256SUMS
while read -r digest file; do
  tar -xOf "$archive" "package/${file#vendor/first-worker/}" | cmp - "$file"
done < vendor/SHA256SUMS
)
```

When changing versions, refresh the files from a reviewed package, update [the checksums](SHA256SUMS) and rerun the [extension tests](../extension.test.mjs) on both Node versions.
