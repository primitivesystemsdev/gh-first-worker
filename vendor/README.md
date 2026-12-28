# Where the worker comes from

The 62 files in [first-worker](first-worker/) include the setup code, SQLite CSV and invoice workers, PostgreSQL report setup and service, Next.js and TanStack Start templates, checks, timing replay, job staging and comparison tools, and license from the `@primitivesystemsdev/first-worker` 0.55.0 archive. Keeping them here lets you use the extension without a package manager. Each file matches its entry in the archive byte for byte.

Use [gh-first-worker](../gh-first-worker) to check where a report can run, try a waiting worker, replay timings, check a function, create a project or compare a finished calculation with a local copy of a Primitive job. This subset omits the standalone CLI’s other modes, including its hosted demo. Some printed guides mention additional commands available through the full package.

For saved files, `check-text` also accepts the exact [v1.23.0 worker digest](https://github.com/primitivesystemsdev/gh-first-worker/blob/v1.23.0/vendor/SHA256SUMS) from 0.50.0. Its input checker is unchanged.

## Check against the package

Use the reviewed archive or, after publication, [download it](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.55.0.tgz) as `first-worker-0.55.0.tgz` into a new temporary directory. The SHA-256 is `e7a5e861e9c135f7c98a627d0e51f44cd971e5f6a829d547e40f8329c7c939fb`. Compare it with a trusted copy before unpacking. From this repository's root, set `archive` to the absolute path to that file, then run the following commands in Bash.

```bash
(
set -eo pipefail
test -n "$archive"
printf '%s  %s\n' e7a5e861e9c135f7c98a627d0e51f44cd971e5f6a829d547e40f8329c7c939fb "$archive" | shasum -a 256 -c -
shasum -a 256 -c vendor/SHA256SUMS
while read -r digest file; do
  tar -xOf "$archive" "package/${file#vendor/first-worker/}" | cmp - "$file"
done < vendor/SHA256SUMS
)
```

When changing versions, refresh the files from a reviewed package, update [the checksums](SHA256SUMS) and rerun the [extension tests](../extension.test.mjs) on both Node versions.
