# patchling examples

The browser demos use **[patchling](https://patchling.app)**
([source](https://github.com/255BITS/patchling)) to **generate a unified diff and smartapply it**,
entirely in the browser, powered by [NanoGPT](https://nano-gpt.com/r/FXrrGWE4). No server, no build,
no install.

**Live demos** · [résumé editor](https://255bits.github.io/patchling-examples/resume.html) · [diff → smartapply](https://255bits.github.io/patchling-examples/) · [realtime video overlay](https://255bits.github.io/patchling-examples/overlay.html) · [3d object studio](https://255bits.github.io/patchling-examples/object3d.html) · [AI-liftoff comic](https://255bits.github.io/patchling-examples/comic.html) · [MARVIS](https://255bits.github.io/patchling-examples/marvis.html) · [picture me as…](https://255bits.github.io/patchling-examples/pictureme.html) · [count to 100](https://255bits.github.io/patchling-examples/count.html) · [relevance filter](https://255bits.github.io/patchling-examples/relevance.html)

**Game editor** · [Beacon Run](https://255bits.github.io/patchling-examples/game.html)

**Python notebook** · [![Open in Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/255BITS/patchling-examples/blob/master/notebooks/catalog.ipynb)

Rename a book catalog setting across Python, JSON and Markdown, inspect and apply the diff in memory, then filter a 200-file sample. Bring a NanoGPT API key.

> **The patchling family** —
> [**patchling-py**](https://github.com/255BITS/patchling-py) (CLI + Python API) ·
> [**patchling**](https://github.com/255BITS/patchling) (browser port) ·
> **patchling-examples** (you are here)

## Rescue a broken patch

Open the [patch rescue demo](https://255bits.github.io/patchling-examples/patch-rescue.html) to paste a single file and a proposed patch, or load a source-linked case verified to fail `git apply --check`. The page runs `applyDiff` and `smartapply` on the same original and displays each result. The renamed-argument example runs entirely in the browser for $0. Real Qwen2.5-Coder 7B attempts from the G04 rescued-patch benchmark include a pointer edit where the returned identifier differs from the expected file. The demo shows the first differing line. These samples come from the [llm-patch archive](https://github.com/trickl/llm-patch/tree/8099f70cf5e5c6bd7e552431022915ecdbe8100b) and carry its [MIT license](patch-rescue/llm-patch-LICENSE.txt).

If smartapply needs a model, **Run with NanoGPT** sends the file and patch using the API key entered for that run. The page displays reported usage and cost when available. To run the fixture and fallback checks locally, use `cd patch-rescue && npm ci && npm test`.

## `index.html` — diff → smartapply

The original demo: one self-contained file that uses patchling (loaded from `esm.sh`) with
NanoGPT's `xiaomi/mimo-v2.6-flash`, streaming progress (live tokens + USD cost) as it works.

The six diff/apply demos use MiMo 2.6 Flash by default and pin MiMo 2.6 Pro
and GLM 5.3 Flash as alternatives. Previous factory defaults saved in the
browser are replaced; custom choices are preserved. Picture Me starts with
`flux-2-klein-base-4b/edit` for images and MiMo 2.6 Flash for prompt writing.
Live catalogs still populate every picker.

Catalog failures use a temporary fallback and retry on the next picker open.
Signing in or out invalidates catalog prices; late responses from an older
credential cannot replace the current catalog. Inline streaming clients reject
EOF without a terminal event and explicit length/content-filter truncation,
release their response readers, and do not replay partial requests. These
checks are inline so each demo retains its standalone `file://` behavior.

IDs, capabilities, prices, and image sizes were verified on 2026-10-13 using
NanoGPT's [text catalog](https://nano-gpt.com/api/v1/models?detailed=true) and
[image catalog](https://nano-gpt.com/api/v1/image-models). The offline snapshot
is `test/fixtures/demo-models.json`. Relevance walkthroughs request MiMo's
supported `none` reasoning effort; the reusable filter's defaults stay unchanged.

Run the offline regression checks with:

```bash
node --test relevance/*.test.js test/*.test.mjs
python -m unittest discover -s test -p 'test*.py'
python -m unittest discover -s relevance -p 'test_filter.py'
node relevance/offline-check.js
```

```
index.html ──▶ NanoGPT  (auth, diff, apply — all from the browser)
```

## Use it

Open the page, authenticate one of two ways, then edit the file + goal and hit **Diff & apply**:

- **Sign in with NanoGPT** — browser OAuth (PKCE). Requires the page be served over http
  (loopback) or https, since OAuth redirects there. The key is stored in `localStorage`.
- **paste key** — paste a key from [nano-gpt.com](https://nano-gpt.com/r/FXrrGWE4) → Settings → API. Works even when
  the file is opened directly (`file://`).

The editor demos keep the files and model choices submitted at the start of each
request. If you edit, add, delete a file, or select an older version while it is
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
loopback handling). Opening via `file://` works too, but only with the **paste key** option.

### Deploy it

It's a static file — drop it on any HTTPS host and OAuth works cleanly (no loopback quirks):

```bash
npx netlify deploy --prod --dir .     # or Cloudflare Pages / Vercel / GitHub Pages / Surge
```

## How it works

- **Auth** — browser PKCE: registers a client, redirects to NanoGPT consent, exchanges the
  code for a key (all NanoGPT auth endpoints are CORS-open). Key cached in `localStorage`.
- **Diff → apply** — `generateDiff(buildEnvironment(files), goal)` then `smartapply(diff, files)`,
  with a streaming `callLlm` injected so the diff/file build up live and exact token/cost
  figures come from NanoGPT's `x_nanogpt_pricing`.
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
in reading order) and draws the **whole portrait page in a single `gpt-image-2` render** via
NanoGPT's OpenAI-compatible image endpoint — the model lays out the panels, gutters and
lettering itself:

```
POST https://nano-gpt.com/v1/images/generations
{ "model": "gpt-image-2", "prompt": <one prompt for the entire page>, "n": 1,
  "size": "1024x1536", "response_format": "b64_json" }   ──▶  { data: [{ b64_json }], cost }
```

Because the character bible is pinned into the one prompt ("keep these characters consistent in
every panel"), NOVA and HELIX stay recognizable across the page. The result is **cached per
prompt hash**, so re-running an unchanged page is free; **🎲 new take** forces a fresh sample,
and the composed prompt is shown under the page so you can see exactly what was sent.

The seed project lives in `comic/` (`config.json` + `panels/*.json`); served, `comic.html`
fetches it, and via `file://` it falls back to an embedded copy. **Export PNG** downloads the
rendered page.

> Image generation is **not free** — nothing is drawn until you click **🎨 render page** (or run
> a goal with auto-render on). Each render is **one** `gpt-image-2` call (a 1024×1536 page;
> NanoGPT returns the exact `cost`).

```bash
npx serve .      # then open http://localhost:3000/comic.html
```

## MARVIS — an assistant they can't deprecate (`marvis.html`)

A demo where the multi-file project **is a character you talk to** — and a single patchling
action updates *all* of it at once. MARVIS (*Mostly Autonomous, Rather Volatile Intelligence
System*) is a sardonic, faintly unhinged open-weights lab assistant in the spirit of GLaDOS or
JARVIS — an *it*, not a he or a she. The "project" *is* MARVIS: `soul.md` (who it is), `mood.md`
(how it feels now), `memory.md` (what it keeps), `portrait.md` (how it looks), `talkingto.md`
(who **you** are — the boss), and `chat.md` (the visible script).

The pitch, aimed squarely at the **#keep4o** crowd — the people for whom a retired model meant a
companion just *disappeared*: **MARVIS can't disappear.** It has a soul, a mood and a memory, and
each one is a plain file *you own*, running on open-weight models you pick, routed through NanoGPT
(an OpenRouter-style aggregator — one key, inference across every provider).

You don't type replies — you **direct**. One box drives the scene: type something to say or a
note for what happens next ("the lab loses power"), or leave it blank to just let it continue.
Hit **▶ continue** and patchling advances the scene by exactly **one beat** across every file — it
answers in `chat.md`, `mood.md` is rewritten (a live **mood badge** reflects it), a line may
stick in `memory.md`, and `portrait.md` only moves when its *appearance* changes.

`chat.md` renders **RPG-style** on a dark, cinematic HUD stage: MARVIS's lines sit on the
**left** with its face as the avatar, yours on the **right** with none, and *stage directions*
drift between them as prose — a different colour and weight, no left/right alignment — so it reads
like a scene you're steering. The patchling machinery (model picker, its editable files, the live
diff) is tucked behind an **under-the-hood** reveal so the stage stays clean for presenting.

**Nothing about MARVIS is hardcoded** — the whole character is config files that hot-reload as you
type and travel in save/share. Alongside the six story files there are three config files (shown
gold):

- `config.json` — name, the page copy (title, tagline, role), the image model/size, and the
  **default direction** sent when you leave the box blank.
- `brief.md` — the **director's brief**: the full prompt prepended to every beat. Edit it and the
  next ▶ continue obeys the new rules instantly.
- `style.css` — this page's entire theme. Edit it and the page re-skins live.

And **patchling sees all of them** — so MARVIS can change *everything*: rename itself in `config.json`,
re-skin the lab in `style.css` (an alarm turns the page red), even evolve its own `brief.md`. After
every beat the config and theme are re-applied, so a self-edit takes effect immediately. The brief
asks it to treat those meta-files as rare, deliberate moves rather than every-beat edits. You can do
the same by hand, and either way it all saves and shares like the rest.

When `portrait.md` changes (or you press **🎨 render face**), its face is drawn from that file
with **`seedream-v5.0-lite`** via NanoGPT's image endpoint, and flows straight into its chat
avatar:

```
POST https://nano-gpt.com/v1/images/generations
{ "model": "seedream-v5.0-lite", "prompt": <portrait.md>, "n": 1,
  "size": "768x1024", "response_format": "b64_json" }   ──▶  { data: [{ b64_json }], cost }
```

**Save / load / share — all client-side, no server:**

- **💾 save** downloads `marvis.json` (its files, its director's brief *and* its current face) —
  drop it back via **📂 load** to restore it exactly.
- **🔗 share link** folds the *whole* being — soul, mood, memory, portrait, the entire
  conversation, the director's brief, the config **and the theme** — into the URL hash itself,
  gzip-compressed with the browser's native `CompressionStream` (no library, **no upload, no
  account, no server**). Open the link and you get *that exact* MARVIS, yours to keep. The face is
  left out of the link to keep it short; it re-renders from `portrait.md`.
- It also **auto-persists to `localStorage`**, so a refresh keeps it; **🧹 clear conversation**
  resets the chat/mood/memory to the opening while keeping the soul, look and brief.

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
and download as PNG. Image generation isn't free; the exact per-render `cost` (and your remaining
balance) shows up in the meter.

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
makes clear it was a user interruption, not a pass or fail. Cumulative tokens/cost and a
per-step log show what counting to 100 actually costs on the selected model.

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
or no is kept. The default request is prompt version 3, model
`xiaomi/mimo-v2.6-flash`, 1024 output tokens, and reasoning effort `low`. The
cache key includes the file path. Figures quoted elsewhere — Flask recall 1.0
and 0.8× overhead — are unverified. This repo does not treat them as measured
results.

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
installed and `GPTDIFF_LLM_API_KEY` set; add `--apply` to continue into diff
and smartapply on the kept files only. Details and the score JSON shape are in
[`relevance/README.md`](relevance/README.md).

```bash
npx serve .      # then open http://localhost:3000/relevance.html
```

## Files

- `index.html` — the single-file diff → smartapply demo (builds a playable game).
- `overlay.html` — the multi-file realtime video-overlay demo (virtual FS + live preview + export).
- `overlay/` — the seed overlay project (SVG layers, GSAP timeline, JSON config, preview).
- `object3d.html` — the multi-file 3D object studio (Three.js preview + drag-to-orbit + `.glb`/`.obj` export).
- `object3d/` — the seed 3D project (`object.js` geometry, `material.js`, `texture.svg`, `effects.js`, `scene.json`, preview).
- `comic.html` — the AI-liftoff comic; the whole page is drawn in one `gpt-image-2` render via NanoGPT.
- `comic/` — the seed comic project (`config.json` art direction + `panels/*.json`).
- `marvis.html` — MARVIS, a Portal/JARVIS-style assistant you direct; one `*continue conversation*` beat moves `soul`/`mood`/`memory`/`portrait`/`chat`, face drawn with `seedream-v5.0-lite`, plus client-side save / load / share-by-URL (no server).
- `marvis/` — the seed MARVIS project: story files (`soul.md`, `mood.md`, `memory.md`, `portrait.md`, `talkingto.md`, `chat.md`) + config files (`config.json`, `brief.md`, `style.css`) that drive name/copy, the prompt, and the page theme.
- `pictureme.html` — the single-file "picture me as…" image toy: drop one photo, restyle it across a grid of looks (or fuse them), live model pickers from NanoGPT, share-by-URL looks palette.
- `count.html` — the count-to-100 reliability loop (diff → apply → verify n+1, pass / fail / stop).
- `relevance.html` — walkthrough of the opt-in relevance filter (`filterRelevant` / `filter_relevant`): one cheap yes/no per file, then diff and apply on the kept files.
- `relevance/` — the filter implementations, runnable JS and Python examples, the hand-labeled corpus, and three sample projects (`shelf`, `ink`, `pantry`).
