# Where the worker comes from

The 18 files in [first-worker](first-worker/) are the setup code, entry check, templates and license from [@primitivesystemsdev/first-worker 0.25.0](https://www.npmjs.com/package/@primitivesystemsdev/first-worker/v/0.25.0). Keeping them here lets you use the extension without a package manager. The files match the [source snapshot](https://github.com/primitivesystemsdev/examples/tree/eb08b9cd873aad1aabd154093c0c7e42d296ec70) byte for byte.

Use [gh-first-worker](../gh-first-worker) to check a function or create a project. This subset omits the standalone CLI’s other modes, including its hosted demo. Some printed guides mention additional commands available through the full package.

## Check against the published package

[Download the archive](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.25.0.tgz) as `first-worker-0.25.0.tgz` into a new temporary directory. The SHA-256 is `3c774e5344e9c6aa08a3a1b5d41a25e466f78fb3a8af5b5d1b99df277d138334`. Compare it with a trusted copy before unpacking. From this repository's root, set `archive` to the absolute path to that file, then run the following commands in Bash.

```bash
(
set -eo pipefail
test -n "$archive"
printf '%s  %s\n' 3c774e5344e9c6aa08a3a1b5d41a25e466f78fb3a8af5b5d1b99df277d138334 "$archive" | shasum -a 256 -c -
shasum -a 256 -c vendor/SHA256SUMS
while read -r digest file; do
  tar -xOf "$archive" "package/${file#vendor/first-worker/}" | cmp - "$file"
done < vendor/SHA256SUMS
)
```

When changing versions, refresh the files from a reviewed package, update [the checksums](SHA256SUMS) and rerun the [extension tests](../extension.test.mjs) on both Node versions.
