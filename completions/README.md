# Tab completion for gh first-worker

If Carapace already handles `gh` in your shell, this optional spec suggests
`--timing-log` and `--trial-arrivals` after the deadline and slot count. Type
`gh first-worker size 120000 2 --t` and press Tab to try it after setup.
For `--trial-arrivals`, enter the arrival times yourself. Use `0,0` for two simultaneous reports.

1. Check the [regular extension install](../README.md#install). Check that
   `gh first-worker --help` lists both flags. Carapace can miss a local development symlink made by
   `gh extension install .`.
2. Run `carapace --help` and find “Specs are loaded from”. Keep any existing
   spec or custom choice for this command. Otherwise, copy just
   [gh-first-worker.yaml](gh-first-worker.yaml) into that directory,
   creating the directory if needed. Keep the filename.
3. Run `carapace --list gh-first-worker`. Look for the `user` group and the
   path you just copied. Try Tab after `gh first-worker where --d` for `--demo`.

To check the suggestions without running a report, use Carapace directly.

```sh
carapace gh export gh first-worker size 120000 2 --t
```

Look for `--timing-log` and `--trial-arrivals` under `values`. If you see an empty list, check
that Carapace handles `gh` and that you installed the extension under the
same account.

The spec offers a subset of commands and options. It doesn't read your
project or run app code. Type paths, inputs and trust flags yourself.
See `gh first-worker --help` for every command.

To undo, remove only the unchanged file you copied and reopen the shell.
