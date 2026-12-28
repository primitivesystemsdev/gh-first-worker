# Where the worker comes from

The original 62 files in [first-worker](first-worker/) include the setup code, SQLite CSV and invoice workers, PostgreSQL report setup and service, Next.js and TanStack Start templates, checks, timing replay, job staging and comparison tools, and license from the `@primitivesystemsdev/first-worker` 0.57.0 archive. Keeping them here lets you use the extension without a package manager. Each file matches its entry in the archive byte for byte.

[try-app](try-app/examples/) uses four files from 0.61.0. The supervisor, CLI, input checker and worker come from the same archive. This lets it measure the app function without changing how setup or saved-file verification works. Both packages use the same [license](first-worker/LICENSE).

Use [gh-first-worker](../gh-first-worker) to check where a report can run, try a waiting worker, replay timings, check a function, create a project or compare a finished calculation with a local copy of a Primitive job. This subset omits the standalone CLI’s other modes, including its hosted demo. Some printed guides mention additional commands available through the full package.

For saved files, `check-text` also accepts the exact [v1.23.0 worker digest](https://github.com/primitivesystemsdev/gh-first-worker/blob/v1.23.0/vendor/SHA256SUMS) from 0.50.0. Its input checker is unchanged.

## Check against the packages

Use the reviewed archives or download [0.57.0](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.57.0.tgz) and [0.61.0](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.61.0.tgz) into a new temporary directory. From this repository's root, set `archive` to the absolute path of the 0.57.0 tarball and `trial` to the 0.61.0 tarball. Check both SHA-256 values and every included file in Bash.

```bash
(
set -eo pipefail
test -n "$archive"
test -n "$trial"
printf '%s  %s\n' e0e2b9e2af85ea98603fa4ec66d3ed2d6a85b24f2b24e4fd768cadd2f1ccdb7b "$archive" | shasum -a 256 -c -
printf '%s  %s\n' 09f3653891fd6bcc20d5aee611600ed13d7bf91dd718e25487d007d61c8bf9c6 "$trial" | shasum -a 256 -c -
shasum -a 256 -c vendor/SHA256SUMS
tar -xOf "$trial" package/LICENSE | cmp - vendor/first-worker/LICENSE
while read -r digest file; do
  case "$file" in
    vendor/first-worker/*) source_archive="$archive" ;;
    vendor/try-app/*) source_archive="$trial" ;;
    *) exit 1 ;;
  esac
  tar -xOf "$source_archive" "package/${file#vendor/*/}" | cmp - "$file"
done < vendor/SHA256SUMS
)
```

When changing versions, refresh the files from a reviewed package, update [the checksums](SHA256SUMS) and rerun the [extension tests](../extension.test.mjs) on both Node versions.
