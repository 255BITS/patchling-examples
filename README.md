# Patchling examples

[Try the single-file editor](https://255bits.github.io/patchling-examples/) and choose **Apply sample · no key**. The page runs a saved unified diff through Patchling, adds a reset button and win message to a puzzle, then shows the updated HTML. Press **Play this file** and try +3 four times, then +5. Select **v0** to restore the original.

The browser demos load [Patchling](https://github.com/255BITS/patchling) 0.3.2 from esm.sh. The saved patches run locally after the modules load. Custom goals send your goal and the files being edited to NanoGPT and can incur charges.

## Choose a walkthrough

| Try | What you can do without a key |
| --- | --- |
| [Single-file editor](index.html) | Apply a saved diff, play the puzzle and revisit earlier versions. |
| [Patch rescue](patch-rescue.html) | Compare direct application and smartapply on a patch Git rejects. |
| [Static site editor](static-site.html) | Add a pricing page, review changes to five files and download a ZIP. |
| [Beacon Run](game.html) | Update the level and rules together, play the game and undo the patch. |
| [Résumé editor](resume.html) | Edit Markdown and CSS locally, preview the result and print it. |
| [Relevance filter](relevance.html) | Inspect the labeled projects, tasks and prompt before running the model. |

For the Python walkthrough, [open the catalog notebook in Colab](https://colab.research.google.com/github/255BITS/patchling-examples/blob/master/notebooks/catalog.ipynb). **Run all** renames a setting across Python, JSON and Markdown in memory and tests the relevance cache on 200 files with a local keyword check. Set `LIVE = True` only to send the samples to NanoGPT. The live run can make 200 relevance decisions in addition to generation and any repair calls.

Find the libraries in [Python](https://github.com/255BITS/patchling-py), [JavaScript](https://github.com/255BITS/patchling) and [Rust](https://github.com/255BITS/patchling/tree/main/rust). The Rust example runs with `cargo run --example apply` from the source tree's `rust/` directory.

More browser demos include the [realtime overlay](overlay.html), [3D object studio](object3d.html), [comic](comic.html), [MARVIS chat](marvis.html), [photo restyler](pictureme.html) and [counting loop](count.html).

## Rescue a broken patch

Open the [patch rescue demo](https://255bits.github.io/patchling-examples/patch-rescue.html) to paste a single file and a proposed patch, or load a source-linked case verified to fail `git apply --check`. The page runs `applyDiff` and `smartapply` on the same original and displays each result. The renamed-argument example runs entirely in the browser for $0. Real Qwen2.5-Coder 7B attempts from the G04 rescued-patch benchmark include a pointer edit where the returned identifier differs from the expected file. The demo shows the first differing line. These samples come from the [llm-patch archive](https://github.com/trickl/llm-patch/tree/8099f70cf5e5c6bd7e552431022915ecdbe8100b) and carry its [MIT license](patch-rescue/llm-patch-LICENSE.txt).

If smartapply needs a model, **Run with NanoGPT** sends the file and patch using the API key entered for that run. The page displays reported usage and cost when available. To run the fixture and fallback checks locally, use `cd patch-rescue && npm ci && npm test`.

## `index.html` — diff → smartapply

The **Apply sample** button works on the original `index.html` even when signed out. It refuses model-assisted repair. Manual changes are saved with their path in the version strip when you switch versions or apply a new edit. History lasts until you close or reload the page. A generated patch that adds or removes files is rejected by this single-file editor.

The six diff/apply demos use MiMo 2.6 Flash by default and pin MiMo 2.6 Pro
and GLM 5.3 Flash as alternatives. Previous factory defaults saved in the
browser are replaced. Custom choices are preserved. Picture Me starts with
`flux-2-klein-base-4b/edit` for images and MiMo 2.6 Flash for prompt writing.
Live catalogs still populate every picker.

The text pickers skip paused models and incompatible input or output types.
When the catalog is unavailable, the picker offers your saved choices and presets.
Reopen it to retry or type an exact ID and press Enter. An unlisted ID stays
selected until you change it. Signing in or out clears cached prices.
Inline streaming clients reject EOF without a terminal event and explicit length/content-filter truncation,
release their response readers, and do not replay partial requests. These
checks are inline so each demo retains its standalone `file://` behavior.

IDs, capabilities, prices, and image sizes were verified on 2026-10-13 using
NanoGPT's [text catalog](https://nano-gpt.com/api/v1/models?detailed=true) and
[image catalog](https://nano-gpt.com/api/v1/image-models). The offline snapshot
is [test/fixtures/demo-models.json](test/fixtures/demo-models.json). It records
historical prices. The meters mark estimates with `~` and display “Cost unavailable”
when neither a USD charge nor usable rates are available.

## Run the checks

With Node 24.24.0, Python 3.11+ and Git installed, the core checks need no API key or package downloads.

```bash
node --test relevance/*.test.js test/*.test.mjs
python -m unittest discover -s test -p 'test*.py'
python -m unittest discover -s relevance -p 'test_filter.py'
node relevance/offline-check.js
```

To test the pinned browser engine, ZIP export and notebook, install these dependencies first. Use a Python virtual environment for the notebook.

```bash
npm ci --prefix patch-rescue
npm ci --prefix static-site
python -m pip install patchling==0.9.4
npm test --prefix patch-rescue
npm test --prefix static-site
python notebooks/check_catalog.py
```

## Use it

For a custom edit on the homepage, sign in or paste a key, enter a goal, then choose **Diff & apply with NanoGPT**. Both methods save the key in `localStorage` for demos on the same origin until you sign out. Sign-out prevents further queued model calls using the old key. A request already sent may still be billed.

- **Sign in with NanoGPT** — browser OAuth (PKCE). Requires the page be served over http
  (loopback) or https, since OAuth redirects there. The key is stored in `localStorage`.
- **paste key** — paste a key from [nano-gpt.com](https://nano-gpt.com/r/FXrrGWE4) → Settings → API. Works even when
  the file is opened directly (`file://`).

The editor demos keep the files and model choices submitted at the start of each request. If you edit, add, delete a file, or select an older version while it is
running, the older result is discarded and your newer work stays in the editor. Run the
request again against that version. A successful multi-file apply can be undone
until the next manual project edit; a failed request keeps any still-valid undo.

In MARVIS, conversation replies remain independent of personality changes and
survive undoing a personality change. Clearing the conversation or loading a save
invalidates pending replies, personality changes, and portrait results. An older
save-file read cannot replace a newer load or edits made while it was being read.
The saved JSON format stays unchanged.

### Serve it locally (for OAuth)

```bash
npx serve .      # then open the printed http://localhost:3000
```

Use the `localhost` URL (the page auto-switches `127.0.0.1` → `localhost` to match NanoGPT's
loopback handling). You can open `index.html` via `file://` for the sample or use **paste key** for a custom goal. The page still needs access to esm.sh.

### Deploy it

It's a static file — drop it on any HTTPS host and OAuth works cleanly (no loopback quirks):

```bash
npx netlify deploy --prod --dir .     # or Cloudflare Pages / Vercel / GitHub Pages / Surge
```

## How it works

- **Auth** — browser PKCE: registers a client, redirects to NanoGPT consent, exchanges the
  code for a key (all NanoGPT auth endpoints are CORS-open). Key cached in `localStorage`.
- **Diff → apply** — `generateDiff(buildEnvironment(files), goal)` then `smartapply(diff, files)`,
  with a streaming `callLlm` for live progress. Token counts are rough word counts until
  NanoGPT returns usage metadata.
- A no-op (empty/unparseable diff, or unchanged result) is shown explicitly, not silently.

## Beacon Run game editor (`game.html`)

Guide a courier across Copper Ridge to light the beacon. Click the preview and use the arrow keys and Space, or use the on-screen controls. [Play Beacon Run](https://255bits.github.io/patchling-examples/game.html).

**Apply sample** uses a recorded diff and Patchling’s deterministic apply path. It adds a moving platform to `level.json` and doubles the beetles in `rules.json`. **Custom goal** uses your NanoGPT key to generate a fresh diff from the current files. The key stays in the editor for the session and is sent to NanoGPT for custom goals.

Inspect **Last diff**, edit either JSON file by hand, or undo the last change. Each successful apply restarts the game in its sandboxed iframe. If a file fails validation, the last playable level keeps running. To run locally, serve the repository with `python3 -m http.server` and open `/game.html`. Goal runs load the pinned Patchling release from esm.sh.

## Résumé editor (`resume.html`)

Open [the résumé editor](https://255bits.github.io/patchling-examples/resume.html)
or open `resume.html` locally. Edit `resume.md` or `theme.css` to update the
live preview. The Markdown renderer supports headings, paragraphs, ordered
and unordered lists, bold, italics, inline code, and HTTP(S) or email links.
The preview renders raw HTML as text and blocks external resources.

For a goal such as “tailor this for a staff backend role,” enter a NanoGPT API
key and choose **Apply goal**. The page sends the two files and your goal to
NanoGPT using Patchling’s `generateDiff` and `smartapply`. **Undo goal** restores
both files together. The résumé and key stay in page memory between edits.

Choose **Print / Save PDF** and select **Save as PDF** in your browser’s print
dialog. It prints the full themed résumé, including pages beyond the preview
viewport. Manual editing, live preview, and printing work offline.

## Sharing an editable project

In the overlay, 3D object and comic demos, choose **Share** to capture the current project files,
including additions, deletions and the text in the editor. Copy the link to let someone open and
edit their own copy. Shared overlay and 3D code runs when the recipient chooses **Run shared preview**.
The comic shares its panel sources and config. The recipient can render an image from them.

The demo puts gzip-compressed snapshots in the URL fragment when the link fits in 8,192 characters.
For larger links, the dialog gives you a snapshot to publish yourself as a secret GitHub Gist.
Name the file `patchling-project.json`, then paste the published Gist URL into the dialog.
The demo verifies the contents and links to that revision. Anyone with the link can read all the
files. Review them for secrets before sharing. Snapshots support up to 256 text files and 512 KiB
of UTF-8 JSON.

## Realtime video overlay (`overlay.html`)

A second demo that shows patchling editing a **multi-file project**: a broadcast/stream
overlay built from SVG layers + a [GSAP](https://gsap.com) timeline + a JSON config + the
preview that stitches them together. Describe a change in the **Goal** box and patchling
rewrites *all* of them — **adding or removing files** as needed — and the looping preview
re-renders live (opening → middle hold → closing, on repeat).

There is **no real filesystem**. The "project" is an in-memory `{ path: content }` map (a
virtual FS) held in the page. `smartapply` returns a fresh map; the harness diffs it against
the current one (added / removed / changed) and swaps the result into the DOM by rebuilding a
single sandboxed `<iframe srcdoc>`. A tiny **mini-bundler** inlines every file into that one
document:

- `<!-- include-config: config.json -->` → `<script>window.OVERLAY_CONFIG = {…}</script>`
- `<!-- include: layers/foo.svg -->` → the raw SVG markup (so GSAP can animate its shapes)
- local `<script src="overlay.js">` → inlined; the GSAP CDN `<script>` is left untouched

So it stays a plain static HTML file — open it directly (`file://`) or serve it; nothing is
ever written to disk.

**Export bundle** runs the same bundler and downloads `overlay-bundle.html`: one self-contained,
transparent 1920×1080 file you can drop into an OBS *Browser Source*, screen-record, or hand to
a video editor.

The seed project lives in `overlay/` (`preview.html`, `overlay.js`, `config.json`,
`layers/*.svg`). When served, `overlay.html` fetches those files; opened via `file://` it falls
back to an identical copy embedded in the page.

```bash
npx serve .      # then open http://localhost:3000/overlay.html
```

## 3d object studio (`object3d.html`)

A multi-file project that renders in **3D**: patchling edits the geometry (`object.js`), the
material (`material.js`), an SVG `texture.svg`, the lighting/animation (`effects.js`) and a
`scene.json` config; the preview on the right rebuilds the object live with [Three.js](https://threejs.org)
and **OrbitControls** (drag to orbit, scroll to zoom). Describe a change in the **Goal** box
("turn it into a glowing crystal") and *all* the files are rewritten at once.

Same virtual-FS + sandboxed `<iframe srcdoc>` + **mini-bundler** pattern as the overlay:

- `<!-- include-config: scene.json -->` → `<script>window.SCENE_CONFIG = {…}</script>`
- `<!-- include-texture: texture.svg -->` → `window.SCENE_TEXTURE_SVG` (the SVG as a data URL)
- local `<script src="object.js">` (and `material.js`, `effects.js`) → inlined; the Three.js
  importmap / CDN `<script>` is left untouched

**Download** exports a real 3D-modelling file — `.glb` (binary glTF, embeds the material + the
SVG texture) or `.obj` (geometry-only, universal) — that imports straight into Blender, Maya,
Unity, or Three.js. The exporter runs inside the sandboxed preview and hands the bytes to the
page via `postMessage`, which triggers the download.

The seed project lives in `object3d/` (`preview.html`, `scene.json`, `object.js`, `material.js`,
`texture.svg`, `effects.js`); served, `object3d.html` fetches it, and via `file://` it falls
back to an embedded copy.

```bash
npx serve .      # then open http://localhost:3000/object3d.html
```

## AI-liftoff comic (`comic.html`)

A demo where the re-render actually **generates an image**. It's a comic page —
*LIFTOFF*, a cyborg (NOVA) and an emergent AI (HELIX) living through the moment of AI
liftoff — built from a multi-file project: a JSON art-direction `config.json` (shared **style**
+ **palette** + a **character bible**) and one JSON file per **panel** under `panels/`
(`span`, `shot`, `cast`, `scene`, `caption`, `dialogue`, `fx`).

Describe a change in the **Goal** box ("make it more action packed") and patchling rewrites the
config + panels — **adding or removing panels** as it sees fit. The harness then **organizes
every panel into one prompt** (style + character bible + each panel's scene/caption/dialogue/FX,
in reading order) and draws the **whole portrait page in a single `ideogram:4@0` render** via
NanoGPT's OpenAI-compatible image endpoint — the model lays out the panels, gutters and
lettering itself:

```
POST https://nano-gpt.com/v1/images/generations
{ "model": "ideogram:4@0", "prompt": <one prompt for the entire page>, "n": 1,
  "size": "1664x2496", "response_format": "b64_json" }   ──▶  { data: [{ b64_json }], cost }
```

Because the character bible is pinned into the one prompt ("keep these characters consistent in
every panel"), NOVA and HELIX stay recognizable across the page. The result is **cached per
prompt hash**, so re-running an unchanged page is free; **🎲 new take** forces a fresh sample,
and the composed prompt is shown under the page so you can see exactly what was sent.

The seed project lives in `comic/` (`config.json` + `panels/*.json`); served, `comic.html`
fetches it, and via `file://` it falls back to an embedded copy. **Export PNG** downloads the
rendered page.

> Image generation is **not free** — nothing is drawn until you click **🎨 render page** (or run
> a goal with auto-render on). Each default render is one `ideogram:4@0` call for a 1664×2496 page.

```bash
npx serve .      # then open http://localhost:3000/comic.html
```

## MARVIS chat and personality editor (`marvis.html`)

Choose **Send** for a chat reply. MARVIS streams the reply into `chat.md` and displays the conversation beside its portrait. To change the character, open **under the hood** and type a direction such as “Make the assistant more concise and change the theme to blue.” Choose **Apply** to run Patchling.

The editable files are `soul.md`, `mood.md`, `memory.md`, `portrait.md`, `talkingto.md`, `brief.md`, `config.json` and `style.css`. A personality request includes the last 40 lines of the chat as read-only context. Undoing a personality change keeps the conversation. Editing `config.json` changes the name, copy and image settings.

When an applied change updates `portrait.md`, or you choose **render face**, the demo requests a portrait from NanoGPT. The default is `hidream-i1-fast` at 768×1024. New images can incur charges.

- **Save** downloads the files and current portrait as `marvis.json`. **Load** restores the snapshot.
- **Share link** places the editable files in a compressed URL fragment. Clear **with conversation** to replace the chat with its opening lines. Check the other files, especially `memory.md`, for private information before sharing. Anyone with the link can read them. The image is omitted.
- The demo saves state in `localStorage`. **Clear conversation** resets the chat, mood and memory while retaining other edits.

Renders are **cached per portrait hash**; **🎲 new look** forces a fresh sample. The seed lives in
`marvis/` (six story `*.md` files + `config.json` / `brief.md` / `style.css`); served, `marvis.html` fetches them, and via `file://` it falls
back to an embedded copy.

```bash
npx serve .      # then open http://localhost:3000/marvis.html
```

## Picture me as… (`pictureme.html`)

A single-file image toy: **drop in one photo and see yourself reimagined** — a Renaissance
oil painting, a cyberpunk hero, a claymation toy, a marble bust, a 90s anime cel. Pick a few
**looks** (or write your own / add custom ones), hit **✨ Transform each** and every selected
look renders side-by-side, or **🧬 Fuse selected** to blend them into one hybrid (a chat model
art-directs the merged prompt first). Your photo is downscaled and cropped in-browser and never
leaves the page except to the image model you pick.

The model pickers are loaded **live** from NanoGPT so new models appear automatically:
`/api/v1/image-models` (filtered to image-edit models, newest released first) for the art, and
`/api/v1/models` for the fusion writer. Each render is one image-edit call straight from the
browser:

```
POST https://nano-gpt.com/v1/images/generations
{ "model": <picked image model>, "prompt": <look>, "imageDataUrl": <your cropped photo>,
  "n": 1, "response_format": "b64_json" }   ──▶  { data: [{ b64_json }], cost }
```

Your **looks palette** persists to `localStorage` and travels in a **🔗 share looks** URL
(the looks + selection + model picks, base64 in the hash) — no server, no upload. Results zoom
and download as PNG. Image generation can incur charges. The meter covers images only. Fusing styles also makes a separate text request. If the account or selected photo changes during cropping or prompt writing, the old photo is discarded before the image request.

```bash
npx serve .      # then open http://localhost:3000/pictureme.html
```

## Count to 100 (`count.html`)

A third demo that turns patchling into a **reliability loop**. There's one uneditable file —
`count` — holding a single integer. Each step the harness asks patchling to *add 1*, applies the
diff, and **verifies** the result is exactly the previous number plus one:

```
for (i = 0; count < 100; i++):
    diff  = generateDiff({ count }, "increment by exactly 1")
    count = Number(smartapply(diff).count)
    if count !== prev + 1:  FAIL and stop
PASS when count reaches 100
```

The loop ends three ways, each spelled out: it **passes** when it reaches 100 (every step
verified), **fails** the instant a step doesn't land on n+1 (showing what the model wrote vs.
what was expected), or **stops** when you press **Stop** — which aborts the in-flight call and
reports a user interruption. The log tracks each step. The run uses the two model IDs selected when you pressed Start.

```bash
npx serve .      # then open http://localhost:3000/count.html
```

## Static site editor (`static-site.html`)

[Open the static site editor](https://255bits.github.io/patchling-examples/static-site.html) to explore Fold Press, a three-page site with shared CSS and a JSON page index. **Apply sample** runs a saved pricing-page diff through Patchling without a key. Follow the new links in the preview, inspect the changed files under **Source**, or **Undo patch**. **Export ZIP** downloads the current HTML, CSS and JSON at the archive root. Extract it and open `index.html`.

**Custom goal** uses your NanoGPT key to send the current files and goal to the model when you click **Generate & apply**. The key stays in the tab. Both modes apply the diff in memory using Patchling’s deterministic path. A failed patch keeps the previous files. The sandboxed preview renders passive HTML and local CSS. Export includes the original source shown in the editor.

To run locally, serve the repository root with `python -m http.server` and open `/static-site.html`. The browser loads pinned modules from esm.sh (Patchling) and jsDelivr (fflate). To run the regression tests, use `cd static-site && npm ci && npm test`. The tests run offline after dependencies are installed.

## Relevance filter (`relevance.html`)

An opt-in step in front of diff and apply. `filterRelevant` (JavaScript) and
`filter_relevant` (Python) ask a cheap model, once per file, whether that file
is relevant to the task. Only the yeses are passed to `generateDiff` /
`smartapply` (and the Python equivalents). Anything that is not a leading yes
or no is kept. The default request uses prompt version 4, model
`xiaomi/mimo-v2.6-flash`, up to 1,024 output tokens and reasoning effort `none`.
The cache key includes the file path, model and effort. Compare the kept files
with the hand labels and inspect any misses before requesting an edit.

After filtering, the **Edit the kept files** panel passes that map to
`<describe-change>` and fills the goal with the selected task. Generate a
diff, inspect the proposed file contents, and choose **Apply changes** or
**Discard**. **Undo** restores the prior kept-file map. Selecting another task
or rerunning the filter closes the previous editor. The sample corpus stays
available for repeat runs.

The page walks through three hand-labeled sample projects — a small Express
bookstore API (`shelf`), a Python notebook CLI (`ink`), and a React recipe box
(`pantry`). Labels live in `relevance/corpus.json` and are what a benchmark
script should score against: `tasks[].relevant` is the positive class, and
every other file under that project's root is a negative.

```bash
node relevance/example.js --check
node relevance/example.js --project shelf --task paginate-books --dry-run
python relevance/example.py --check
python relevance/example.py --project ink --task search-tag --dry-run
node relevance/offline-check.js
```

`--check` and `--dry-run` do not call a model. A live run needs `patchling`
installed and `PATCHLING_LLM_API_KEY` set. Add `--apply` to continue into diff
and smartapply on the kept files only. Details and the score JSON shape are in
[`relevance/README.md`](relevance/README.md).

```bash
npx serve .      # then open http://localhost:3000/relevance.html
```

## Files

- `index.html` — the single-file editor with a playable puzzle and a recorded patch.
- `overlay.html` — the multi-file realtime video-overlay demo (virtual FS + live preview + export).
- `overlay/` — the seed overlay project (SVG layers, GSAP timeline, JSON config, preview).
- `object3d.html` — the multi-file 3D object studio (Three.js preview + drag-to-orbit + `.glb`/`.obj` export).
- `object3d/` — the seed 3D project (`object.js` geometry, `material.js`, `texture.svg`, `effects.js`, `scene.json`, preview).
- `comic.html` — the AI-liftoff comic; the whole page is drawn in one `ideogram:4@0` render via NanoGPT.
- `comic/` — the seed comic project (`config.json` art direction + `panels/*.json`).
- `marvis.html` — chat with MARVIS, edit its personality and theme, draw a portrait with `hidream-i1-fast`, or save and share a snapshot.
- `marvis/` — the seed MARVIS project: story files (`soul.md`, `mood.md`, `memory.md`, `portrait.md`, `talkingto.md`, `chat.md`) + config files (`config.json`, `brief.md`, `style.css`) that drive name/copy, the prompt, and the page theme.
- `pictureme.html` — the single-file "picture me as…" image toy: drop one photo, restyle it across a grid of looks (or fuse them), live model pickers from NanoGPT, share-by-URL looks palette.
- `count.html` — the count-to-100 reliability loop (diff → apply → verify n+1, pass / fail / stop).
- `relevance.html` — walkthrough of the opt-in relevance filter (`filterRelevant` / `filter_relevant`): one cheap yes/no per file, then diff and apply on the kept files.
- `relevance/` — the filter implementations, runnable JS and Python examples, the hand-labeled corpus, and three sample projects (`shelf`, `ink`, `pantry`).
