# Use a parser location to scope a repair

When a parser locates two declarations of the same variable in one scope,
the module already contains the information needed for a rename. Pass it
as the only source argument to the Patchling CLI. Reserve relevance scoring
for cases where the set of files is uncertain.

## Reproduce the error offline

Use a new temporary directory, Node.js and the [walkthrough installation](README.md#run-the-recording).
Keep a separate copy of the original file for review.

```sh
work=$(mktemp -d) || exit 1
mkdir "$work/project" && cd "$work/project" || exit 1
cat > labels.mjs <<'JS'
export function labelPosition(point, margin) {
  const [x, y] = point;
  const left = x - margin;
  const x = Math.max(0, left);
  return [x, y];
}
JS
cp labels.mjs ../original.mjs
node --check labels.mjs
```

The check should fail on line 4 with `Identifier 'x' has already been declared`.
Decide which binding to change before generating a patch. Here the first
`x` is a coordinate. The later one is the clamped label position.

## Optional paid repair

Set `OPENAI_API_KEY` in the shell environment. This sends the example and
instruction to OpenAI. Local matching runs first during application. A
model repair of the diff can incur an additional charge.

```sh
patchling --openai --apply --apply-json --nobeep --local-first \
  --save-diff ../repair.patch --max_tokens 4000 \
  --model gpt-6.3-astra --reasoning-effort xhigh \
  --applymodel gpt-6-luna --apply-reasoning-effort none \
  "Fix the duplicate x declaration in labels.mjs:4. Rename the original coordinate and its use to pointX. Keep the clamped x and the rest unchanged." \
  labels.mjs > ../receipt.json
```

Check the exit status. Inspect `../receipt.json` for `ok: true`, the one
changed path and an empty `apply.failed`. The `filter` entry should be
null or absent. Run the parser again and compare the files.

```sh
node --check labels.mjs
diff -u ../original.mjs labels.mjs
```

A diff exit status of 1 indicates differences. Verify only the coordinate
and its use changed. Source selection controls what the model reads. Always
review the actual changes in a disposable copy and rerun application tests
before publishing.

## What happened in a larger project

We tried two paid repairs of one duplicate declaration in a browser game
with 130 eligible files. Both used the same failed source tree, model pair
and reasoning settings. The first attempt scored optional files and used
the project's repair brief. The second used the parser location, one
module and a shorter instruction. Both generated the same patch byte for
byte, changed one file and needed zero model calls during application.

| Input selection | Files sent for generation | Filter input tokens | Generation input tokens | Generation output tokens |
| --- | ---: | ---: | ---: | ---: |
| Decisions plus required files | 5 | 254,766 | 41,877 | 260 |
| Exact module and short instruction | 1 | 0 | 10,091 | 411 |

These are reported token counts from one failure. Changing both file selection
and the brief means the result cannot isolate the contribution of either.
A missing export, a partial patch or a failing integration test may need
both sides of an interface. For those cases, [pin known inputs and score
the remaining files](README.md#try-scored-file-selection).
