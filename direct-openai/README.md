# Try direct OpenAI with the Patchling CLI

Change the winning score from 10 to 12 in a rule and its JSON setting.
The walkthrough creates two files in a temporary directory, checks the exact
contents and filenames after the edit, then removes the directory.

## Run the recording

Use this source revision for the new options. Run from the examples repository root
with a virtual environment active.

```sh
python -m pip install "patchling @ https://github.com/255BITS/patchling-py/archive/1395097f10001c31493bfb2397c6dfa0e9e9d380.tar.gz"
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
can each incur charges. For this run the script calls the equivalent of the
following command in its temporary copy.

```sh
patchling --openai --apply --nobeep \
  --model gpt-6.3-astra --reasoning-effort xhigh \
  --applymodel gpt-6-luna --apply-reasoning-effort none \
  --max_tokens 12000 \
  "In rules.txt and goal.json replace 10 with 12. Preserve all formatting. Change nothing else." \
  rules.txt goal.json
```

For a larger project, `--filter-relevant --filter-model gpt-6-luna --filter-reasoning-effort none`
can narrow the files in the generation prompt. Filtering can send each candidate file
in its own request. Select only files that may go to the provider.

## Use the same provider in application code

- [Python](https://github.com/255BITS/patchling-py/blob/1395097f10001c31493bfb2397c6dfa0e9e9d380/docs/api.md#openai_options) accepts `**openai_options(model="gpt-6.3-astra", reasoning_effort="xhigh")` for generation and `**openai_options(reasoning_effort="none")` for repairs.
- [Node](https://github.com/255BITS/patchling/blob/0fb784667176912d47f5231f22abddb71b8c13bf/README.md#direct-openai-from-node) accepts `openAIOptions({ model: 'gpt-6.3-astra', reasoningEffort: 'xhigh' })` and `openAIOptions({ reasoningEffort: 'none' })` on separate calls.
- [Rust](https://github.com/255BITS/patchling/blob/0fb784667176912d47f5231f22abddb71b8c13bf/rust/MODELS.md#direct-openai) offers `model::openai_completion` with `ChatOptions` and the optional `http` feature. The native generation example accepts `--live --openai`.

Each helper opts into the direct endpoint. The existing NanoGPT examples keep
their current provider and credentials.
