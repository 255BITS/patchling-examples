# One patch, three languages

JavaScript, Python and Rust read the same two files in [`project/`](project) and
apply the same two patches. Nothing in `project/` is changed. There are no model
calls and no API key.

- [`change.patch`](change.patch) edits both files. The first hunk has a wrong line
  number and wrong counts, as model output often does. The edit is still unique,
  so it applies.
- [`stale.patch`](stale.patch) expects different text in `docs/usage.md`. The whole
  patch is refused, including its valid edit to `settings.toml`.

Each program prints the updated files and the refusal. The output of all three
should equal [`expected.txt`](expected.txt).

## Which version you need

| Version | Apply `change.patch` | Refuse `stale.patch` | Print the code |
| --- | --- | --- | --- |
| npm `patchling` 0.3.7 or newer, PyPI `patchling` 0.9.10 or newer | yes | yes | yes |
| npm `patchling` 0.3.6, PyPI `patchling` 0.9.9 | yes | yes | no |

The code (`no_match`) and the path of the refused file came with 0.3.7 and 0.9.10.
With the older packages, the last line of the output is
`refused: no code in this version`.

The Rust crate is on [crates.io](https://crates.io/crates/patchling). The Rust
program here uses a checkout of [patchling](https://github.com/255BITS/patchling)
at `v0.3.7` or later.

## Run it with the released packages

From the root of this repository, with Node and a Python virtual environment:

```bash
npm install --no-save --package-lock=false patchling@0.4.0
node portable/apply.mjs

python -m pip install patchling==0.10.0
python portable/apply.py
```

## Run it from checkouts

Clone `patchling` and `patchling-py` beside this repository. From the root of this
repository, install the JavaScript checkout and compare its output:

```bash
npm install --no-save --package-lock=false ../patchling
node portable/apply.mjs | diff portable/expected.txt -
```

For Python, use the environment from the previous section. It supplies the
dependencies, and `PYTHONPATH` selects the checkout:

```bash
PYTHONPATH=../patchling-py python portable/apply.py | diff portable/expected.txt -
```

For Rust, [`Cargo.toml`](rust/Cargo.toml) already points to `../patchling/rust`:

```bash
cargo run --quiet --manifest-path portable/rust/Cargo.toml | diff portable/expected.txt -
```

`diff` prints nothing when the output matches.

## Use the code, not the message

Branch on `code`. The message text can change between releases. The programs catch
`SyntaxError` in JavaScript and `ValueError` in Python so that they also run on
older packages. Since 0.3.7 and 0.9.10, both raise the exported `PatchError`, which
is a subclass of those types. The executor contract
[explains every code](https://github.com/255BITS/patchling/blob/main/docs/executor-contract.md#error-codes).
