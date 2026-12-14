# Try direct OpenAI with the Patchling CLI

Change the winning score from 10 to 12 in a rule and its JSON setting.
The walkthrough creates two files in a temporary directory, checks the exact
contents and filenames after the edit, then removes the directory.

## Run the recording

Use this source revision for the new options. Run from the examples repository root
with a virtual environment active.

```sh
python -m pip install "patchling @ https://github.com/255BITS/patchling-py/archive/4a0e3f89fa6d6236954ccb8a2f14b7c816514c3d.tar.gz"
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
patchling --openai --apply --apply-json --nobeep --local-first --save-diff ../attempt.patch \
  --model gpt-6.3-astra --reasoning-effort xhigh \
  --applymodel gpt-6-luna --apply-reasoning-effort none \
  --max_tokens 12000 \
  "In rules.txt and goal.json replace 10 with 12. Preserve all formatting. Change nothing else." \
  rules.txt goal.json
```

`--apply-json` writes an application report to standard output. Check the
exit status, `ok` and `apply.failed` before trusting the files. The example
prints the reported input and output token counts for each stage. A repair
count of zero means all edits matched locally. Requests without usage data
can leave gaps. Refer to the provider for billing.

To test the original proposal offline, run
`patchling-apply --check --smart-match ../attempt.patch` in a clean copy
of the starting files. This uses the matching rules from `--local-first`.
The proposal excludes any later model repairs. Keep the applied files if
you need to reproduce the exact result.

## Try scored file selection

```sh
python direct-openai/walkthrough.py --live --decisions
```

This adds `--filter-relevant --filter-api decisions --filter-threshold 0.1`
and `--filter-keep goal.json --filter-no-score-kept`. GPT-6 Luna scores
`rules.txt`. The required setting `goal.json` goes straight to generation.
If the classifier misses the rule, the final content check can catch the
missing edit. Use only files that may go to OpenAI.

In a larger project, pin required files and set `--filter-budget-bytes N`
to limit the source text sent to generation, including file headers.
Use `--filter-task "Find the score rule and its settings"` to give the
classifier a short question while generation still sees the complete task.
With `--filter-skip-over-budget`, an optional file that could never fit
alongside the required files can skip classification. The filter reserves
room for required files and uncertain answers first.
Instructions, images, classification and output can still incur charges.
See the [comparison with chat](https://github.com/255BITS/patchling-py/tree/4a0e3f89fa6d6236954ccb8a2f14b7c816514c3d/bench/relevance#compare-openai-file-selection)
before choosing a threshold. To keep a record in your project add
`--filter-decisions ../selection.json` and `--filter-cache ../scores.json`.
JavaScript and Python can reuse the same scores offline.

## When to split a change

Try the same edit in two steps. The [walkthrough](walkthrough.py) checks
the new target in `goal.json` before passing that number and `rules.txt`
to the display step. Each step gets one input and a fresh copy of the last
verified project. A successful exit still needs a content check. An edit
that touches the wrong file stops the run.

```sh
python direct-openai/walkthrough.py --staged
```

Add `--live` to pay for **two generations**, plus any model repairs.
Each live step saves its own proposal and reports its token counts. All
copies, including the proposals, disappear when the example exits.
`--decisions` applies only to the joint live run. Each staged step already
knows which single file it needs.

For these two short files, one joint request is usually simpler. In one
live trial both approaches produced identical files. Splitting the edit
used 339 input and 141 output tokens across the two generations. The joint
request used 183 input and 104 output tokens. Neither needed a repair.

Use a separate pass when you can learn something useful between edits.
For example, after changing a browser game, measure the real layout of the
new controls on a phone. Give the next call the clipped labels, a screenshot
and just the relevant view and style files. Verify the new layout and run
the full game tests before publishing. For longer runs, keep the last
verified copy and the next step together so a failure can resume there.

## When a validator identifies the file

Suppose a browser reports an identifier declared twice in one function.
[Try a single-file repair](parse-error.md) before scoring the whole project.
The example shows how to verify the result and when to widen the search.

## Use the same provider in application code

- [Python](https://github.com/255BITS/patchling-py/blob/4a0e3f89fa6d6236954ccb8a2f14b7c816514c3d/docs/api.md#openai_options) accepts `**openai_options(model="gpt-6.3-astra", reasoning_effort="xhigh")` for generation and `**openai_options(reasoning_effort="none")` for repairs.
- [Node](https://github.com/255BITS/patchling/blob/bbaf07b9092c124047cfa0551bf7cc33bfb89181/README.md#direct-openai-from-node) accepts `openAIOptions({ model: 'gpt-6.3-astra', reasoningEffort: 'xhigh' })` and `openAIOptions({ reasoningEffort: 'none' })` on separate calls.
- [Rust](https://github.com/255BITS/patchling/blob/bbaf07b9092c124047cfa0551bf7cc33bfb89181/rust/MODELS.md#direct-openai) offers `model::openai_completion` with `ChatOptions` and the optional `http` feature. The native generation example accepts `--live --openai`.

Each helper opts into the direct endpoint. The existing NanoGPT examples keep
their current provider and credentials.
