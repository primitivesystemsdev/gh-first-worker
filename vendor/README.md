# Where the worker comes from

The 21 files in [first-worker](first-worker/) are the setup code, entry check, timing replay, templates and license from [@primitivesystemsdev/first-worker 0.26.0](https://www.npmjs.com/package/@primitivesystemsdev/first-worker/v/0.26.0). Keeping them here lets you use the extension without a package manager. The files match the [source snapshot](https://github.com/primitivesystemsdev/examples/tree/f6091cc0523f41dd62e0afd3568bc727bd47fd4a) byte for byte.

Use [gh-first-worker](../gh-first-worker) to replay timings, check a function or create a project. This subset omits the standalone CLI’s other modes, including its hosted demo. Some printed guides mention additional commands available through the full package.

## Check against the published package

[Download the archive](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.26.0.tgz) as `first-worker-0.26.0.tgz` into a new temporary directory. The SHA-256 is `c41b6499f6482a2d11e445181284737430b2a7c4419d021b4c4cf4299976f0f2`. Compare it with a trusted copy before unpacking. From this repository's root, set `archive` to the absolute path to that file, then run the following commands in Bash.

```bash
(
set -eo pipefail
test -n "$archive"
printf '%s  %s\n' c41b6499f6482a2d11e445181284737430b2a7c4419d021b4c4cf4299976f0f2 "$archive" | shasum -a 256 -c -
shasum -a 256 -c vendor/SHA256SUMS
while read -r digest file; do
  tar -xOf "$archive" "package/${file#vendor/first-worker/}" | cmp - "$file"
done < vendor/SHA256SUMS
)
```

When changing versions, refresh the files from a reviewed package, update [the checksums](SHA256SUMS) and rerun the [extension tests](../extension.test.mjs) on both Node versions.
