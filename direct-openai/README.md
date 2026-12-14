# Try direct OpenAI with the Patchling CLI

Change the winning score from 10 to 12 in a rule and its JSON setting.
The walkthrough creates two files in a temporary directory, checks the exact
contents and filenames after the edit, then removes the directory.

## Run the recording

Use this source revision for the new options. Run from the examples repository root
with a virtual environment active.

```sh
python -m pip install "patchling @ https://github.com/255BITS/patchling-py/archive/30d16610749e791c1b0300e56b804722920ad56c.tar.gz"
python direct-openai/walkthrough.py
```

The recording applies a saved diff with `patchling-apply --local-only`. It stays
offline even with a key set. The expected result is

```text
Verified the two files in a temporary directory.
rules.txt Win at 12 points.
goal.json {"points":12}
```

## Try live generation

Set `OPENAI_API_KEY` in your terminal or server environment. Keep provider keys
out of browser scripts, command arguments and committed files.

```sh
python direct-openai/walkthrough.py --live
```

This sends the goal and both samples to OpenAI. Generation and file repairs
can each incur charges. The CLI first saves the proposal next to the temporary
project. Each edit then tries local matching. Only unresolved edits can incur
repair charges. The walkthrough verifies the proposal and removes the whole
temporary directory on exit. To retain your own patch, run the equivalent
command in a disposable project with a fresh output path.

```sh
patchling --openai --apply --nobeep --local-first --save-diff ../attempt.patch \
  --model gpt-6.3-astra --reasoning-effort xhigh \
  --applymodel gpt-6-luna --apply-reasoning-effort none \
  --max_tokens 12000 \
  "In rules.txt and goal.json replace 10 with 12. Preserve all formatting. Change nothing else." \
  rules.txt goal.json
```

## Try scored file selection

```sh
python direct-openai/walkthrough.py --live --decisions
```

This adds `--filter-relevant --filter-api decisions --filter-threshold 0.1`.
Each candidate goes to GPT-6 Luna for a separate paid check. Select only files
that may go to OpenAI. The sample deliberately needs both files. A larger
project can save generation context by dropping files below the threshold.
See the [comparison with chat](https://github.com/255BITS/patchling-py/tree/30d16610749e791c1b0300e56b804722920ad56c/bench/relevance#compare-openai-file-selection)
before choosing a threshold. To keep a record in your project add
`--filter-decisions ../selection.json` and `--filter-cache ../scores.json`.
JavaScript and Python can reuse the same scores offline.

## Use the same provider in application code

- [Python](https://github.com/255BITS/patchling-py/blob/30d16610749e791c1b0300e56b804722920ad56c/docs/api.md#openai_options) accepts `**openai_options(model="gpt-6.3-astra", reasoning_effort="xhigh")` for generation and `**openai_options(reasoning_effort="none")` for repairs.
- [Node](https://github.com/255BITS/patchling/blob/bbaf07b9092c124047cfa0551bf7cc33bfb89181/README.md#direct-openai-from-node) accepts `openAIOptions({ model: 'gpt-6.3-astra', reasoningEffort: 'xhigh' })` and `openAIOptions({ reasoningEffort: 'none' })` on separate calls.
- [Rust](https://github.com/255BITS/patchling/blob/bbaf07b9092c124047cfa0551bf7cc33bfb89181/rust/MODELS.md#direct-openai) offers `model::openai_completion` with `ChatOptions` and the optional `http` feature. The native generation example accepts `--live --openai`.

Each helper opts into the direct endpoint. The existing NanoGPT examples keep
their current provider and credentials.
