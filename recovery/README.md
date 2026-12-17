# Resume a partial proposal offline

Try a saved three-file diff in a temporary project. No API key or game
files are needed. Use Python 3.10 or newer and
[Patchling 0.9.9](https://pypi.org/project/patchling/0.9.9/).
From the examples repository, run

```bash
python3 -m venv .venv
.venv/bin/python -m pip install patchling==0.9.9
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

## Review one unfinished file

The [correction packet example](correction_packet.py) requires a
development build of the Python CLI. The released 0.9.9 walkthrough above
still works independently. Check `patchling-apply --help` for
`--export-pending`, then run from the examples repository

```bash
python3 recovery/correction_packet.py
```

Set `PATCHLING_APPLY` to select a different executable. The example uses
a temporary checkout, a saved proposal and a handwritten answer.

```text
The patch skipped return on line 7. The live steps file is unchanged.
The packet includes Launch and the failed hunk. Only steps may change.
Kept return and Launch. Applied steps once. No model requests.
```

`--export-pending steps` previews bytes and estimated tokens. Adding
`--packet ../input.json` saves the private text, failed edit, staged work
and hashes. In a real project, review the packet before giving it to an
author. Add `--dependency PATH` only when a specific read-only file is
needed. The answer must target `staged_text` and keep the successful work.
The script first tries an out-of-scope answer and checks that it fails.
It then previews and stages the reviewed answer. Only `--local-only`
installs it. The previously completed file keeps its bytes and timestamp.

Use [the recovery guide](https://gptdiff.255labs.xyz/recovery/)
for receipt fields, private storage and the optional paid repair path.
