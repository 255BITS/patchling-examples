# Working in patchling-examples

Static example pages for [Patchling](https://github.com/255BITS/patchling), plus a
few terminal examples. There is no build step. The default branch is `master`.
[README.md](README.md) describes each example.

## Layout

- `*.html` in the root are the demo pages. `gallery.html` lists them. Some load
  scripts and data from a folder of the same name, such as `game/`.
- `recorded-diff.mjs` reads, colors and applies recorded diffs without a model, for
  `safe-migration.html`, `accessible-page.html` and `row-guard.html`.
- `patch-rescue/`, `static-site/`, `safe-migration/`, `row-guard/` and `make-game/` have
  their own `package.json` and tests.
- `notebooks/`, `recovery/`, `direct-openai/`, `saltmere/` and `portable/` are
  Python, terminal or multi-language examples.
- `test/` holds the shared tests.

## Patchling version

The pages import a published release from esm.sh. Do not point them at a branch or
an unpublished version. `test/demo-pin.test.mjs` holds the browser version and fails
if the pages, `gallery.html`, or the `package.json` and lock files in `patch-rescue/`,
`static-site/`, `safe-migration/`, `row-guard/` and `make-game/` differ from it. It also
checks that the Python version agrees between the notebook, `gallery.html` and
`.github/workflows/demo-pin.yml`. The same test holds the PGlite version for the workers
and package files in `safe-migration/` and `row-guard/`.

The versions written in README files, including those in example folders, are not
checked. Find them with `git grep -nE '0\.3\.6|0\.9\.9'`, using the current versions.

## Serve

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://localhost:8000/`. The pages need a network connection to load Patchling.

## Test

These need no key, no downloads and no network:

```bash
node --test relevance/*.test.js test/*.test.mjs
python -m unittest discover -s test -p 'test*.py'
python -m unittest discover -s relevance -p 'test_filter.py'
node relevance/offline-check.js
```

[Run the checks](README.md#run-the-checks) lists the tests that need packages or a
browser.

## Do not spend money

Recorded samples and the tests above are free. These send requests to a paid model.
Do not run them unless you are asked to:

- a custom goal, chat or image request on any page
- **Run with NanoGPT** in the patch rescue demo, and the model run in the relevance demo
- the scripts in `relevance/` without `--dry-run` (see [relevance/README.md](relevance/README.md))
- the notebook with `LIVE = True`
- the live run described in [direct-openai/README.md](direct-openai/README.md)
- `make-game/make-game.mjs` and `make-game/make-model.mjs` without `--offline`

Never commit an API key.
