# Where the worker comes from

Of the 64 files under [first-worker](first-worker/), 54 come from `@primitivesystemsdev/first-worker` 0.57.0.

The [saved worker](first-worker/examples/function-worker.mjs) and [app trial](try-app/examples/function-worker.mjs) use the same `function-worker.mjs` from 0.69.0, unchanged through 0.70.0. It treats Next.js route groups and dynamic folders as literal names. Keep existing workers with their original queues.

The [PostgreSQL client](first-worker/examples/next-postgres/client.ts) for Next.js and TanStack Start comes from 0.92.1. It accepts the exact receipt path or that path with the browser’s own origin. It still uses bracket access for JSON fields so apps can keep `noPropertyAccessFromIndexSignature` enabled.

The [Next.js route planner](first-worker/examples/next-postgres/plan-route.mjs) also comes from 0.92.1. Keep it with the matching client. The planner checks all three template digests before fitting inactive copies for `postgres --nextjs --fit-app`. Both unchanged worker copies still come from the 0.70.0 archive.

[check-preview.mjs](first-worker/examples/bring-a-job/check-preview.mjs) and the three remaining [try-app](try-app/examples/) files match 0.61.1. The checker verifies the original saved answer bytes for a terminal trial.

[check-entry.mjs](first-worker/examples/bring-a-job/check-entry.mjs), [stage.mjs](first-worker/examples/bring-a-job/stage.mjs) and [replay.mjs](first-worker/examples/bring-a-job/replay.mjs) match 0.61.3. Staging checks for runtime imports before creating a review folder. Comparison stops on a missing or ambiguous directory.

[size.mjs](first-worker/worker-pilot/size.mjs) and [log-trace.mjs](first-worker/worker-pilot/log-trace.mjs) match 0.68.0. They replay CSV timings, timed `try-app` results or completed attempts from a local timing log.

[serve.mjs](first-worker/examples/own-function/serve.mjs) and 11 of the 13 [CSV](csv/) files match 0.63.0. The timeout instructions in new workers keep the path to a nested example. CSV setup checks for an existing starter or SQLite files before creating another directory. New CSV workers check the approved month with `work-checked ID YYYY-MM` before calculating or replaying a report.

The [CSV guide](csv/examples/first-export/README.md) alone comes from 0.90.2. It explains how to check a partially restored export before pickup. The 0.63.0 helper supports `--check` and file saves. Skip the optional `--stdout` example with this helper.

The [read-only CSV checker](csv/examples/first-export/check-csv.mjs) comes from 0.91.0. The extension runs it directly in the original starter directory. All nine archives share the same [license](first-worker/LICENSE).

Use [gh-first-worker](../gh-first-worker) to check where a report can run, try a waiting worker, replay timings, check a function, create a project or compare a finished calculation with a local copy of a Primitive job. This subset omits the standalone CLI’s other modes, including its hosted demo. Some printed guides mention additional commands available through the full package.

For saved files, `check-text` also accepts the exact [v1.31.0 worker digest](https://github.com/primitivesystemsdev/gh-first-worker/blob/v1.31.0/vendor/SHA256SUMS) from 0.57.0 and the [v1.23.0 worker digest](https://github.com/primitivesystemsdev/gh-first-worker/blob/v1.23.0/vendor/SHA256SUMS) from 0.50.0. The input checker is identical in all three versions.

## Check against the packages

Use the reviewed archives or download [0.57.0](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.57.0.tgz), [0.61.1](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.61.1.tgz), [0.61.3](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.61.3.tgz), [0.68.0](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.68.0.tgz), [0.70.0](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.70.0.tgz) and [0.63.0](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.63.0.tgz) into a new temporary directory. From this repository's root, set `archive` to the absolute path of the 0.57.0 tarball, `trial` to 0.61.1, `comparison` to 0.61.3, `sizing` to 0.68.0, `routes` to 0.70.0 and `csv` to 0.63.0. Set `fit` to the absolute path of [0.92.1](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.92.1.tgz), `csv_guide` to [0.90.2](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.90.2.tgz) and `csv_check` to [0.91.0](https://registry.npmjs.org/@primitivesystemsdev/first-worker/-/first-worker-0.91.0.tgz). Check all nine SHA-256 values and every included file in Bash.

```bash
(
set -eo pipefail
test -n "$archive"
test -n "$trial"
test -n "$comparison"
test -n "$sizing"
test -n "$csv"
test -n "$routes"
test -n "$fit"
test -n "$csv_guide"
test -n "$csv_check"
printf '%s  %s\n' e0e2b9e2af85ea98603fa4ec66d3ed2d6a85b24f2b24e4fd768cadd2f1ccdb7b "$archive" | shasum -a 256 -c -
printf '%s  %s\n' 938bdbf207c2b4f0c0efe561b8c9dc3df64257a0cd15efa0d150cd9ac05502ed "$trial" | shasum -a 256 -c -
printf '%s  %s\n' 6f37b371a0066847b83a212de7d3a11429509f68eb419046b305cfc1401017a8 "$comparison" | shasum -a 256 -c -
printf '%s  %s\n' 5380375268413d94c6aad0afae10bf2e1af6b9b4621febed0c123c86bc0f7860 "$sizing" | shasum -a 256 -c -
printf '%s  %s\n' b6bad7897694b1b22b7ac9468d39a814ff43359aa9ac434eadf156fce3c8414b "$csv" | shasum -a 256 -c -
printf '%s  %s\n' 4d0a17be34fd17303a42e471ac3d44dd20537034f332c5aa03ffc7e935c88167 "$routes" | shasum -a 256 -c -
printf '%s  %s\n' 4112d9f43ad3edd570c213610d894d54d55f232f285dd4dd1f2131dbc652423b "$fit" | shasum -a 256 -c -
printf '%s  %s\n' d13b2e33ebd413194ccf71c2bc36511b5f16ecb8095474cd80c5afe4440a2a15 "$csv_guide" | shasum -a 256 -c -
printf '%s  %s\n' 0dcab8f137a6a409f78e7327262f7f53786626ef4bfd8c325631b94a0ad7bfd4 "$csv_check" | shasum -a 256 -c -
shasum -a 256 -c vendor/SHA256SUMS
tar -xOf "$csv_check" package/LICENSE | cmp - vendor/first-worker/LICENSE
tar -xOf "$csv_guide" package/LICENSE | cmp - vendor/first-worker/LICENSE
tar -xOf "$fit" package/LICENSE | cmp - vendor/first-worker/LICENSE
tar -xOf "$routes" package/LICENSE | cmp - vendor/first-worker/LICENSE
tar -xOf "$trial" package/LICENSE | cmp - vendor/first-worker/LICENSE
tar -xOf "$comparison" package/LICENSE | cmp - vendor/first-worker/LICENSE
tar -xOf "$sizing" package/LICENSE | cmp - vendor/first-worker/LICENSE
tar -xOf "$csv" package/LICENSE | cmp - vendor/first-worker/LICENSE
while read -r digest file; do
  case "$file" in
    vendor/first-worker/examples/next-postgres/plan-route.mjs) source_archive="$fit" ;;
    vendor/first-worker/examples/next-postgres/client.ts) source_archive="$fit" ;;
    vendor/first-worker/examples/function-worker.mjs|vendor/try-app/examples/function-worker.mjs) source_archive="$routes" ;;
    vendor/first-worker/examples/bring-a-job/check-preview.mjs|vendor/try-app/*) source_archive="$trial" ;;
    vendor/first-worker/examples/bring-a-job/check-entry.mjs|\
    vendor/first-worker/examples/bring-a-job/stage.mjs|\
    vendor/first-worker/examples/bring-a-job/replay.mjs) source_archive="$comparison" ;;
    vendor/first-worker/worker-pilot/size.mjs|vendor/first-worker/worker-pilot/log-trace.mjs) source_archive="$sizing" ;;
    vendor/csv/examples/first-export/check-csv.mjs) source_archive="$csv_check" ;;
    vendor/csv/examples/first-export/README.md) source_archive="$csv_guide" ;;
    vendor/first-worker/examples/own-function/serve.mjs|vendor/csv/*) source_archive="$csv" ;;
    vendor/first-worker/*) source_archive="$archive" ;;
    *) exit 1 ;;
  esac
  tar -xOf "$source_archive" "package/${file#vendor/*/}" | cmp - "$file"
done < vendor/SHA256SUMS
)
```

When changing versions, refresh the files from a reviewed package, update [the checksums](SHA256SUMS) and rerun the [extension tests](../extension.test.mjs) on both Node versions.
