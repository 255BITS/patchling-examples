# Relevance filter

Opt-in step in front of `generateDiff` / `smartapply` (JavaScript) and
`generate_diff` / `smartapply` (Python).

For each eligible file, the filter asks a model whether the file is relevant.
A leading standalone “yes” keeps it and a “no” drops it. An unclear or
missing answer also keeps it, marked **keep?** (`failed_open`). Review these
files before paying for generation. The cache stores only clear decisions.

Both languages use the same defaults.

| Setting | Default |
| --- | --- |
| model | `xiaomi/mimo-v2.6-flash` |
| prompt | version 4 (system instructions and a user message with path, task and content) |
| output tokens | 1024 |
| reasoning effort | `none` for MiMo 2.6 Flash and Pro, `low` for other IDs |
| concurrency | 8 |
| max bytes | 200000, cut on a code-point boundary |
| input tokens | 12000, counted as ceil(Unicode code points / 4) |
| retries | 2 more attempts after a timeout, 5xx, or billing-reservation error |

The cache key is a sha256 of length-prefixed UTF-8 fields, in order: prompt
version, model, output-token limit, the reasoning effort actually sent
(`none`, `low`, another explicit value, or empty when that parameter was omitted), task, **file path**, mode
(`full`, `truncated`, or `binary`), the preview note, and the exact body sent.
Each field is `<utf-8 byte length>:<bytes>` and a newline. A full file whose
text is `abc` does not share a key with a longer file truncated to `abc`.
Two paths never share a decision, even when the bytes match and the cache is
off. A rejected `reasoning_effort` is stored under the empty-effort key;
later lookups try the requested effort first, then empty. A cache read failure is a miss.
A cache write failure is logged. Neither aborts the run. A missing or
non-JSON model envelope fails open and is not cached. Valid UTF-8 bytes are
decoded to text before the call, and that text is what the result maps
forward. A leading UTF-8 BOM stays in that text. A truncated trailing
sequence keeps the valid prefix, so bytes `0x61 0xC3` stay the text `a`.
Any other invalid UTF-8, including a non-empty buffer that decodes to
nothing, is binary: the model is not called, and an include policy forwards
the original bytes. An ignored path is excluded before that decode.

The examples use the same [v4 parity cases](fixtures/parity/relevance.json) as the Python and JavaScript source trees. Explicit effort values take precedence. Use `null` in JavaScript or `None` in Python to omit the parameter. If a model rejects the parameter with a 4xx error naming it, the filter retries once without it, except for the account errors below.

The included HTTP clients require a nonblank API key. A 401, 402 or 403 stops new requests, including retries. In-flight requests can finish. The filter keeps unchecked files marked uncertain, skips caching those decisions and reports the HTTP status in `rejectedStatus` (JavaScript) or `rejected_status` (Python). Check the key and model access for a 401 or 403, or the account balance for a 402. Run the filter again before generating a diff.

## Use the filter

Install `patchling` for the language you use. Run the snippets from `relevance/` with
`files`, `task`, an API key and the provider’s API base URL supplied by your application.
Filtering, generation and repair can each incur charges. These examples stop for review if any answer is uncertain.
Generation and any repair run on the kept map. `updated` contains that subset
and any paths the patch creates. Keep the other project files separately.

```javascript
import { buildEnvironment, generateDiff, smartapply } from "patchling";
import { filterRelevant, postChat } from "./filterRelevant.js";

const opts = { apiKey, baseUrl, model: "xiaomi/mimo-v2.6-flash" };
if (!apiKey?.trim()) throw new Error("Set an API key before filtering.");
const filtered = await filterRelevant(files, task, {
  model: "xiaomi/mimo-v2.6-flash",
  maxOutputTokens: 1024,
  reasoningEffort: "none",
  callLlm: (req) => postChat(req, { apiKey, baseUrl }),
});
if (filtered.rejectedStatus) throw new Error(`Filter rejected (HTTP ${filtered.rejectedStatus}). Check your account.`);
if (filtered.failedOpen) throw new Error("Review the uncertain decisions before editing.");
if (!Object.keys(filtered.relevant).length) throw new Error("No files were selected.");
const diff = await generateDiff(buildEnvironment(filtered.relevant), task, opts);
const updated = await smartapply(diff, filtered.relevant, opts);
```

```python
from patchling import build_environment, generate_diff, smartapply
from filter_relevant import filter_relevant, post_chat

options = dict(api_key=api_key, base_url=base_url, model="xiaomi/mimo-v2.6-flash")
if not api_key or not api_key.strip():
    raise ValueError("Set an API key before filtering.")
filtered = filter_relevant(
    files,
    task,
    call_llm=post_chat,
    api_key=api_key,
    base_url=base_url,
    model="xiaomi/mimo-v2.6-flash",
    max_output_tokens=1024,
    reasoning_effort="none",
)
if filtered.get("rejected_status"):
    raise ValueError(f"Filter rejected (HTTP {filtered['rejected_status']}). Check your account.")
if filtered["failed_open"]:
    raise ValueError("Review the uncertain decisions before editing.")
if not filtered["relevant"]:
    raise ValueError("No files were selected.")
diff = generate_diff(build_environment(filtered["relevant"]), task, **options)
updated = smartapply(diff, filtered["relevant"], **options)
```

`filterRelevant` lives in `filterRelevant.js`. `filter_relevant` lives in
`filter_relevant.py`. Both take the LLM client as an argument
(`postChat` / `post_chat` here) so the yes/no loop can be tested
without a network call.

## Sample projects

| id | what it is | tasks |
| --- | --- | --- |
| `shelf` | Express bookstore API | pagination, USD prices, request ids, health counts, path-not-content |
| `ink` | Python notebook CLI (stdlib only) | search by tag, markdown export, remembered notebook, reject empty notes |
| `pantry` | React recipe box | live search, detail metadata, favorites, match count in the header |

The answer key lives in `corpus.json`, outside the sample trees. Each tree
shows the starting state. Ink searches titles and bodies, Pantry accepts
search text but filters only by tag, and Shelf returns its full catalog.
The tasks describe changes to make.

To run a sample project's own README, make a scratch copy first. For example,
from the repository root on macOS or Linux, run the following commands.

```bash
scratch=$(mktemp -d)
cp -R relevance/projects/ink "$scratch/ink"
cd "$scratch/ink"
python -m ink --notebook notes.json add --title Market --body lemons
python -m ink --notebook notes.json search lemon
```

Use a fresh shell at the repository root for the commands below. Corpus checks
compare each project's file list with the manifest. A notebook, export, build
folder or package lock created in a sample tree can make those checks fail.
Move generated files out of the sample tree and run `--check` again.

A file is relevant when a correct edit has to modify it, or would be wrong
without the symbols that file defines. Files that only share a topic are
left out. That list is the positive class. Every other file under the
project root is a negative.

`shelf` / `path-not-content` is the path-key case. `src/lib/note.js` and
`src/notes/note.js` are byte-for-byte the same, and only `src/notes/note.js`
is relevant. The project has no checkout caller. This exercise stops after
filtering and scoring. Both scripts reject `--apply` for it before any calls.
Try `usd-prices` to follow a Shelf edit through generation and application.

```json
{
  "project": "shelf",
  "task": "request-id",
  "decisions": [
    { "path": "src/middleware/requestLog.js", "relevant": true, "answer": "yes" }
  ]
}
```

This is an excerpt. `example.js --out` and `example.py --out` write one row
per project file. Each path must belong to the selected project, appear
once and have a boolean `relevant` value. Score the saved file locally with
`node relevance/benchmark.js --score run.json` or `python relevance/example.py --score run.json`.

## Run

From the repository root, use `--check` alone to validate the corpus, `--list`
to see tasks and `--dry-run` to preview the first prompt. These commands
need no key or Patchling installation.

```bash
node relevance/example.js --check
node relevance/example.js --list
node relevance/example.js --project pantry --task detail-meta --dry-run
node relevance/benchmark.js

python relevance/example.py --check
python relevance/example.py --project ink --task reject-empty --dry-run
python relevance/test_filter.py
node --test relevance/filter.test.js
node relevance/offline-check.js
```

`offline-check.js` is a syntax and import check (`node --check`, `py_compile`,
and importing `filter_relevant` and `corpus_check`). It does not call a model
and does not import patchling.

### Run with a model

Install `patchling` for the language you choose and set `PATCHLING_LLM_API_KEY`.
Set `PATCHLING_LLM_BASE_URL` to use a different OpenAI-compatible endpoint.
The scripts also support the legacy `GPTDIFF_` names through the installed package.
The same credentials are used for filtering, generation and repair.

Removing `--dry-run` starts paid requests. Here the first command calls the
filter, then the other two score the same answers locally.

```bash
node relevance/example.js --project shelf --task paginate-books --out run.json
node relevance/benchmark.js --score run.json
python relevance/example.py --score run.json
```

`--out` writes or replaces the named file. Choose a regular file in a
writable directory outside the sample projects. The scripts reject links
and protect `corpus.json` before making requests.

Add `--apply` to a live run for a diff and
an in-memory edit. This may cost extra. The scripts skip generation when
no files are kept, and report an error if all answers are uncertain. A
credential or balance rejection stops new calls after the in-flight batch.
Some uncertain answers can still be passed to `--apply` alongside clear
decisions. Use the browser walkthrough to review a selection before editing it.

## Ignore patterns

Both languages skip the same case-insensitive globs unless `ignore` is
`false`. `**` crosses directories. `*` does not.

```
**/package-lock.json
**/yarn.lock
**/pnpm-lock.yaml
**/bun.lock
**/bun.lockb
**/npm-shrinkwrap.json
**/Cargo.lock
**/Gemfile.lock
**/poetry.lock
**/Pipfile.lock
**/composer.lock
**/go.sum
**/uv.lock
**/pdm.lock
**/flake.lock
**/pubspec.lock
**/packages.lock.json
**/Package.resolved
**/*.min.js
**/*.min.mjs
**/*.min.css
**/*.map
**/dist/**
**/build/**
**/.next/**
**/coverage/**
**/__pycache__/**
**/*.pyc
**/*.pyo
**/*.generated.*
```

The walkthrough page is `relevance.html` at the site root. Serve the repo
(`npx serve .`) so it can fetch the sample files. The repo root contains
`.nojekyll` so GitHub Pages copies the sample trees as static files, including
the Python package modules, and does not run them through Jekyll.
