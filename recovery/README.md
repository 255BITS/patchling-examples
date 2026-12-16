# Resume a partial proposal offline

Try a saved three-file diff in a temporary project. No API key or game
files are needed. Use the [Python source checkout](https://github.com/255BITS/patchling-py)
with `--recovery-dir` support. The version pinned for the catalog notebook
predates this feature.

From the examples repository with a sibling `patchling-py` checkout, run

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -e ../patchling-py
PATCHLING_APPLY="$PWD/.venv/bin/patchling-apply" .venv/bin/python recovery/walkthrough.py
```

If `patchling-apply --help` already lists `--resume`, run
`python3 recovery/walkthrough.py` directly.

```text
Applied steps. Kept the comment and skipped the completed title.
Staged Load and Save. The live labels file still has Leave on line 5.
Resolved Quit and resumed offline. All three files passed validation.
Repeated resume made 0 writes and 0 model requests.
```

In [the script](walkthrough.py), the first command
`patchling-apply --recovery-dir ../run --diagnostics ../proposal.patch`
exits with status 1. The patch asks to remove `Exit` but the source says
`Leave`. The first hunk of `labels` adds one row in the private stage, so
the pending block starts at row 5 there and row 4 on disk. The other
two paths can finish independently.

After reviewing the conflict, the example changes only `Leave` to `Quit`.
`patchling-apply --resume ../run --check` verifies that the result is
uniquely present between `footer` and `end` without writing anything.
`--resume ../run --local-only` then applies the earlier edit, preserving
CRLF. A caller-selected Python validator checks every byte. The last
resume reuses that result and checks that no file was rewritten.

Use [the recovery guide](https://github.com/255BITS/patchling-py/blob/main/docs/recovery.md)
for receipt fields, private storage and the optional paid repair path.
