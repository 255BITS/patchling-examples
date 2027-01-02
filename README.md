# Patchling examples

[Browse all twenty-one examples](https://255bits.github.io/patchling-examples/gallery.html) by what you can do locally and which actions use a model.

[Try the single-file editor](https://255bits.github.io/patchling-examples/) and choose **Apply sample · no key**. The page runs a saved unified diff through Patchling, adds a reset button and win message to a puzzle, then shows the updated HTML. Press **Play this file** and try +3 four times, then +5. Select **v0** to restore the original.

The browser editors load [Patchling](https://github.com/255BITS/patchling) 0.4.1 from esm.sh. Recorded samples run locally once the modules load. Custom goals send the goal and files to NanoGPT. Generation, relevance checks, repairs, chat and images can each incur charges.

While a request runs, **Stop** cancels the pending work. Requests already sent may still be billed. If you use the keyboard to start a run, focus moves to **Stop**, then to the result unless you've moved on to another field.

## Choose a walkthrough

| Try | What you can do without a key |
| --- | --- |
| [The Bells of Saltmere](https://255bits.github.io/patchling-saltmere/) | Play a strategy RPG, [apply a combat patch](https://255bits.github.io/patchling-saltmere/#patch) and [try two scripts that improve a game from its playtests](saltmere/README.md). |
| [Single-file editor](https://255bits.github.io/patchling-examples/) | Apply a saved diff, play the puzzle and revisit earlier versions. |
| [Moonpond](https://255bits.github.io/patchling-examples/make-game/demos/moonpond/) | Play a game that was made from one sentence, before and after its patch. |
| [Stout knight](https://255bits.github.io/patchling-examples/make-game/demos/knight/) | Turn a 3D model around, play its clips and read the patch that added its crown. |
| [Ocean waves](https://255bits.github.io/patchling-examples/particlegan/demos/ocean/) | Shape looping waves that a small trained network draws in your browser. |
| [Mossy floors](https://255bits.github.io/patchling-examples/particlegan/demos/moss/) | Change the moss and save a seamless floor tile. |
| [Campfire light](https://255bits.github.io/patchling-examples/particlegan/demos/campfire/) | Change the glow and flicker and download the frames. |
| [Patch rescue](https://255bits.github.io/patchling-examples/patch-rescue.html) | Compare direct application and smartapply on eight patches Git rejects. |
| [Static site editor](https://255bits.github.io/patchling-examples/static-site.html) | Add a pricing page, review changes to five files and download a ZIP. |
| [Safe migration](https://255bits.github.io/patchling-examples/safe-migration.html) | Move a sample shop’s customers into their own table in real Postgres and check every order. |
| [A page for everyone](https://255bits.github.io/patchling-examples/accessible-page.html) | Make a shop page work with a screen reader and a keyboard, and check that words and pictures stay in place. |
| [Row guard](https://255bits.github.io/patchling-examples/row-guard.html) | Close the leaks in an app database with four saved diffs, each checked by a real Postgres in your browser. |
| [Beacon Run](https://255bits.github.io/patchling-examples/game.html) | Update the level and rules together, play the game and undo the patch. |
| [Résumé editor](https://255bits.github.io/patchling-examples/resume.html) | Edit Markdown and CSS locally, preview the result and print it. |
| [Relevance filter](https://255bits.github.io/patchling-examples/relevance.html) | Inspect the labeled projects, tasks and prompt before running the model. |
| [Realtime overlay](https://255bits.github.io/patchling-examples/overlay.html) | Change a title in `config.json`, replay the animation and export it for OBS. |
| [3D object studio](https://255bits.github.io/patchling-examples/object3d.html) | Switch the shape in `scene.json` to `box`, orbit it and export a model. |
| [Comic](https://255bits.github.io/patchling-examples/comic.html) | Edit the panel files, inspect the full prompt and share the project. |
| [MARVIS](https://255bits.github.io/patchling-examples/marvis.html) | Edit the personality and theme, save a copy and reload it. |
| [Picture me as…](https://255bits.github.io/patchling-examples/pictureme.html) | Preview a cropped photo and build a palette of looks. |
| [Count to 100](https://255bits.github.io/patchling-examples/count.html) | Inspect the starting value and choose models. Running the loop requires a key. |

For the Python walkthrough, [open the catalog notebook in Colab](https://colab.research.google.com/github/255BITS/patchling-examples/blob/master/notebooks/catalog.ipynb). **Run all** renames a setting across Python, JSON and Markdown in memory and tests the relevance cache on 200 files with a local keyword check. Set `LIVE = True` only to send the samples to NanoGPT. The live run can make 200 relevance decisions in addition to generation and any repair calls.

Find the libraries in [Python](https://github.com/255BITS/patchling-py), [JavaScript](https://github.com/255BITS/patchling) and [Rust](https://github.com/255BITS/patchling/tree/main/rust). The Rust example runs with `cargo run --example apply` from the source tree's `rust/` directory.

For a terminal walkthrough, [try the Patchling CLI with direct OpenAI](direct-openai/README.md). The default run applies a recorded patch offline. The optional live run selects separate models and reasoning levels for generation and repair.

To turn a sentence into a trained network, [train a ParticleGAN with four Patchling-driven steps](particlegan/README.md). Patchling writes the training data, the HNDL networks and the browser demo, and each one has to pass a real check. `--offline` runs the whole path without a key. Play with the results in your browser: [moving water](https://255bits.github.io/patchling-examples/particlegan/demos/ocean/), [dungeon floors](https://255bits.github.io/patchling-examples/particlegan/demos/moss/) and [firelight](https://255bits.github.io/patchling-examples/particlegan/demos/campfire/).

To turn a sentence into a browser game, [let Chromium play what the model wrote](make-game/README.md). Each Patchling diff answers a real playtest, and the game is finished once its winning keys win again on a fresh page. `--offline` replays a recorded run without a key. The same folder [makes an animated 3D model](make-game/README.md#make-a-3d-model) from a sentence.

To keep safe edits after a conflict, [resume a three-file proposal offline](recovery/README.md). The Python walkthrough runs in a temporary directory and verifies that repeating a completed resume writes nothing and calls no model.

To see that the three libraries agree, [apply one patch in JavaScript, Python and Rust](portable/README.md). Each program prints the same files and the same refusal code for a stale patch. The codes are not in a release yet, so that part needs checkouts.

## Rescue a broken patch

Open the [patch rescue demo](https://255bits.github.io/patchling-examples/patch-rescue.html) to paste a single file and a proposed patch, or load one of eight examples that fail `git apply --check`. The page runs `applyDiff` and `smartapply` on the same original. Seven examples match the expected file locally for $0. If the output differs, the demo shows the first differing line.

Try **Pointer name drift in C**. The patch changes the declaration to `input_ptr` but leaves the loop using `input`. Patchling 0.4.1 preserves that exact edit. The result matches the expected text and still needs a fix before it will compile. Always run project checks. The four G04 examples use Qwen2.5-Coder 7B patches from the [llm-patch archive](https://github.com/trickl/llm-patch/tree/8099f70cf5e5c6bd7e552431022915ecdbe8100b) under its [MIT license](patch-rescue/llm-patch-LICENSE.txt).

For a case that needs a model, choose **Stale CSS border**. **Run with NanoGPT** sends the file and patch for at most one model call. The page clears the key after the attempt and displays reported usage and cost when available. Stop leaves the inputs ready to retry. To check the fixtures and fallback locally, use `cd patch-rescue && npm ci && npm test`.

## `index.html` — diff → smartapply

The **Apply sample** button works on the original `index.html` even when signed out. It refuses model-assisted repair. Manual changes are saved with their path in the version strip when you switch versions or apply a new edit. History lasts until you close or reload the page. A generated patch that adds or removes files is rejected by this single-file editor.

The model pickers in the single-file, overlay, 3D, comic, MARVIS and counting demos
use [Hy4 Flash](https://nano-gpt.com/models/text/tencent/hy4-flash) (`tencent/hy4-flash`) by default. Qwen4 35B A3B and Inkling 2 Mini
are the other presets. Saved choices stay selected, including MiMo 2.6.
The retired MiMo 2.5 Pro Ultraspeed setting returns to the default.
Picture Me starts with FLUX 3.1 Image at 1K and uses Hy4 Flash for prompt writing.
Check the displayed estimate each time you change the model or crop.

In the text pickers, choose **change** beside a model to search. Prices show input and output rates in
USD per million tokens. Select a result or enter a complete ID and press Enter.
**Cancel** or Escape keeps the previous choice. The diff model writes the patch.
The apply model runs only when a local edit needs model repair. The progress
panel shows the choices for the submitted request.

The text pickers skip paused models and incompatible input or output types.
When the catalog is unavailable, the picker offers your saved choices and presets.
Reopen it to retry. An unlisted ID stays selected until you change it.
Signing in or out clears account-specific prices.

If a stream ends early, reports truncation or contains only a tool call, the demos
clear the partial proposal and leave the files alone. If a complete proposal
fails during repair, you can still inspect the proposed diff. The clients
release their response readers and do not replay partial requests. These
checks are inline so each demo retains its standalone `file://` behavior.

### What an image request costs

The [catalog snapshot](test/fixtures/demo-models.json) records rates from 2026-12-13.
Check the [image catalog](https://nano-gpt.com/api/v1/image-models) and
[text catalog](https://nano-gpt.com/api/v1/models?detailed=true) for current prices.

| Action | Model and size | Estimated USD per image |
| --- | --- | ---: |
| Transform a look in Picture Me | FLUX 3.1 Image, 1K | $0.03 |
| Render a comic page | Ideogram 4.6, portrait (3:4) | $0.06 |
| Render a MARVIS portrait | Recraft V4.1 Flash V2, 768×1024 | $0.007 |

Three looks in Picture Me request three images. To try a lower price, open
**Models & options** and select **FLUX.3 Image Klein Edit** ($0.008 at 768×768).
**Fuse** also makes a text request. The meters mark estimates with `~` and
display “Cost unavailable” when there is no reported charge or usable rate.

## Run the checks

With Node 24.24.0, Python 3.11+ and Git installed, the core checks need no API key or package downloads.

```bash
node --test relevance/*.test.js test/*.test.mjs
python -m unittest discover -s test -p 'test*.py'
python -m unittest discover -s relevance -p 'test_filter.py'
node relevance/offline-check.js
```

To test the pinned browser engine, ZIP export, database migration, row guard and notebook, install these dependencies first. Use a Python virtual environment for the notebook.

```bash
npm ci --prefix patch-rescue
npm ci --prefix static-site
npm ci --prefix safe-migration
npm ci --prefix row-guard
npm ci --prefix make-game
python -m pip install patchling==0.10.1
npm test --prefix patch-rescue
npm test --prefix static-site
npm test --prefix safe-migration
npm test --prefix row-guard
npm test --prefix make-game
python notebooks/check_catalog.py
python recovery/walkthrough.py
```

For the optional browser tests, set `CHROME_BIN` to a Chromium executable.
The tests use local fixtures for model lists, generation and failures.

```bash
npm install --no-save --package-lock=false playwright-core patchling@0.4.1
node --test test/browser/*.mjs
```

## Use it

For a custom edit on the homepage, sign in or paste a key, enter a goal, then choose **Diff & apply with NanoGPT**.

- **Sign in with NanoGPT** redirects away and back. Serve the site from localhost or HTTPS. Sign in before you start editing, or cancel the redirect and paste a key to keep a draft.
- **Paste key** uses your key from [NanoGPT](https://nano-gpt.com/r/FXrrGWE4) under Settings → API. Choosing it cancels a sign-in that is still opening. Press Enter or choose **Save**. Escape clears and closes the key field.
- The single-file, overlay, 3D, comic, MARVIS, Picture Me, counting and relevance demos share a saved key in `localStorage` on the same origin. Sign out to remove it. Beacon Run, the site editor and the résumé editor keep a separate key in page memory. Patch rescue uses one key per attempt.
- Saving a key or signing out cancels an earlier sign-in across the eight demos that share the key. If you left a sign-in open in another tab, check the account status at the top before starting another request.
- **Stop** cancels pending work. A request already sent can still be billed. Changing accounts also invalidates pending results in the signed-in demos.

When browser storage is blocked or full, a warning tells you which settings
will disappear on reload. You can still paste a key for this tab. Browser
sign-in needs session storage for the redirect. Download a MARVIS save or
copy a Picture Me palette link before closing a tab that cannot save your work.

The editor demos keep the files and model choices submitted at the start of each request. If you edit, add, delete a file, or select an older version while it is
running, the older result is discarded and your newer work stays in the editor. Run the
request again against that version. A successful multi-file apply can be undone
until the next manual project edit. A failed request keeps any still-valid undo.

In MARVIS, conversation replies remain independent of personality changes and
survive undoing a personality change. Clearing the conversation or loading a save
invalidates pending replies, personality changes, and portrait results. An older
save-file read cannot replace a newer load or edits made while it was being read.
The saved JSON format stays unchanged.

### Serve it locally

From the examples folder, start a server and open [the homepage](http://localhost:8000/).

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Use `http://localhost:8000/` for sign-in. Beacon Run, the relevance filter,
patch rescue, the static site editor, safe migration, the page for everyone and
the row guard need HTTP to load their local modules and data. The other eight
demos can also open as files with their companion scripts in place. Use **Paste
key** if sign-in is unavailable. Browser imports from esm.sh and other CDNs still
need a network connection.

### Deploy it

Serve the HTML, scripts (including `browser-settings.js`, `module-error.js`, `request-focus.js`, `sign-in.mjs` and `project-share.js`), styles (including `account-controls.css`) and sample project directories together on an HTTPS static host. Preserve relative paths and serve `.mjs` as JavaScript. Keep `.nojekyll` for GitHub Pages. Test the sample and sign-in callback on the deployed origin.

## How it works

- The browser uses PKCE to register a client, redirect to NanoGPT consent and exchange the code for a key. A canceled or expired callback leaves you on the demo with a retry or paste option.
- **Diff → apply** — `generateDiff(buildEnvironment(files), goal)` then `smartapply(diff, files)`,
  with a streaming `callLlm` for live progress. Token counts are rough word counts until
  NanoGPT returns usage metadata.
- A no-op (empty/unparseable diff, or unchanged result) is shown explicitly, not silently.

## Beacon Run game editor (`game.html`)

Guide a courier across Copper Ridge to light the beacon. Click the preview and use the arrow keys and Space, or use the on-screen controls. [Play Beacon Run](https://255bits.github.io/patchling-examples/game.html).

**Apply sample** uses a recorded diff and Patchling’s deterministic apply path. It adds a moving platform to `level.json` and doubles the beetles in `rules.json`. **Custom goal** uses your NanoGPT key to generate a fresh diff from the current files. The key stays in the editor for the session and is sent to NanoGPT for custom goals.

Inspect **Last diff**, edit either JSON file by hand, or undo the last change. File edits are drafts until you apply or discard them. Applying a valid edit restarts the game. If validation fails, the last playable level keeps running. The sample requires the starting files. Use Undo after trying it or switch to Custom goal to build on your changes. To run locally, serve the repository with `python3 -m http.server` and open `/game.html`. Goal runs load the pinned Patchling release from esm.sh.

## Résumé editor (`resume.html`)

Open [the résumé editor](https://255bits.github.io/patchling-examples/resume.html)
or open `resume.html` locally. Edit `resume.md` or `theme.css` to update the
live preview. The Markdown renderer supports headings, paragraphs, ordered
and unordered lists, bold, italics, inline code, and HTTP(S) or email links.
The preview renders raw HTML as text and blocks external resources.

For a goal such as “tailor this for a staff backend role,” enter a NanoGPT API
key and choose **Apply goal**. The page sends the two files and your goal to
NanoGPT using Patchling’s `generateDiff` and `smartapply`. **Undo goal** restores
both files together until the next manual edit. The résumé and key stay in page memory between edits. Editing a file or changing the key during a request keeps the newer work and discards the pending result.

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

A shared URL opens a separate copy. Later edits do not change the old link. Share again for a new snapshot. If you follow a different project link in the same tab, cancel the replacement prompt to keep your edits.

## Realtime video overlay (`overlay.html`)

Edit `title` in `config.json` to change the lower third. For example, replace
`MIKKEL GARCIA` with `NIGHT SHIFT`. Leave **live edits** on and wait for the
preview to update. Choose **replay** to watch the opening, hold and closing
animation again. The subtitle should still read `TECH CONFLUENCE`.
Try **webcam** to see the overlay on a local camera
preview. Switch back to **transparent** to release the camera. A goal can change the
configuration, SVG layers or [GSAP](https://gsap.com) timeline and add or remove files.

The files live in a `{ path: content }` map in this tab. `smartapply` returns a fresh map.
The page lists the changes and builds one sandboxed preview using the references in `preview.html`.

- `<!-- include-config: config.json -->` → `<script>window.OVERLAY_CONFIG = {…}</script>`
- `<!-- include: layers/foo.svg -->` → the raw SVG markup (so GSAP can animate its shapes)
- local `<script src="overlay.js">` → inline JavaScript. The external GSAP script stays linked.

With **live edits** off, choose **Update preview** after manual edits. Fix any invalid
JSON, missing includes or script errors before downloading. **Export bundle** saves
`overlay-bundle.html` for a transparent 1920×1080 OBS *Browser Source*. The file leaves
out the webcam feed and checkerboard. The starter animation needs a connection to jsDelivr.

The seed project lives in `overlay/` (`preview.html`, `overlay.js`, `config.json`,
`layers/*.svg`). When served, `overlay.html` fetches those files; opened via `file://` it falls
back to an identical copy embedded in the page.

```bash
npx serve .      # then open http://localhost:3000/overlay.html
```

## 3D object studio (`object3d.html`)

Change `"shape": "torusKnot"` to `"shape": "box"` in `scene.json`. Drag to orbit the
object and scroll to zoom. With **live edits** off, the preview stays on the previous
shape until you choose **Update preview**. Downloads wait for the current scene to load.
The preview needs WebGL and access to [Three.js](https://threejs.org) on jsDelivr.

A goal such as “turn it into a glowing crystal” can edit geometry, material, texture,
lighting, animation and scene settings together. The preview assembles them like the overlay.

- `<!-- include-config: scene.json -->` → `<script>window.SCENE_CONFIG = {…}</script>`
- `<!-- include-texture: texture.svg -->` → `window.SCENE_TEXTURE_SVG` (the SVG as a data URL)
- local scripts (`object.js`, `material.js`, `effects.js`) → inline code. The Three.js import map stays linked.

Choose **GLB** for binary glTF with the material and a PNG made from the starter SVG
texture. Choose **OBJ** for geometry only. The sandboxed preview exports the model and
passes the bytes to the page for download.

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

Select a storyboard panel to edit its caption for free. The storyboard follows
your draft. Use **Diff & apply** to edit the panel files with a model.
Inspect the composed prompt below the preview. It includes the style, character descriptions
and panels in reading order. Fix invalid JSON or shorten a prompt over 10,000 UTF-16 code units
before rendering. **Render page** sends the whole prompt in one image request. The image
model handles panel layout, gutters and lettering.

```
POST https://nano-gpt.com/v1/images/generations
{ "model": "ideogram/v4.6", "prompt": <one prompt for the entire page>, "n": 1,
  "size": "portrait_4_3", "response_format": "b64_json" }   ──▶  { data: [{ b64_json }], cost }
```

The page caches successful images by prompt, model and size in this tab. **Render page**
reuses a matching result. **New take** requests a fresh image and replaces the cached
result on success. **Stop render** and newer file edits discard a pending image.

The seed project lives in `comic/` (`config.json` + `panels/*.json`); served, `comic.html`
fetches it, and via `file://` it falls back to an embedded copy. **Export PNG** downloads the
rendered page.

> **Auto-render (paid)** starts off. If enabled, a successful goal can trigger an image
> request. After the first rendering, manual edits and undo can also request images.
> Turn it off to review several edits together before paying for a new page.

```bash
npx serve .      # then open http://localhost:3000/comic.html
```

## MARVIS chat and personality editor (`marvis.html`)

Choose **Send** for a chat reply. MARVIS previews the reply as it arrives and adds the exchange to `chat.md` once it finishes. **Stop reply** keeps the previous conversation. If you started typing another message, you can still copy the unsent one.

Open **under the hood** to edit the files by hand or give a direction such as “Make the assistant more concise and change the theme to blue.” **Apply** sends the personality files and up to 40 recent chat lines to the model. An empty direction uses the default mood and memory prompt. Patchling treats `chat.md` and `talkingto.md` as read-only for this pass. Undoing a personality change keeps the conversation. Fix invalid `config.json` before asking for new replies, changes or images.

Updating `portrait.md` changes the prompt. Choose **render face** to request an image from NanoGPT. The default is `recraft/v4.1/flash/v2/text-to-image` at 768×1024. The page reuses matching images and **new look** requests a fresh one. New images can incur charges.

- **Save** downloads the files and current portrait as `marvis.json`. **Load** restores the snapshot.
- **Share link** makes a compressed URL with the character files, mood and theme. By default the link uses the starter chat and memory. Check **include chat & memory** only if you want to share yours. Review the other files for private details. Anyone with the link can read them. The link omits the portrait image and key.
- On an incoming link, choose **Keep mine** or save your character before choosing **Open shared copy**. Opening replaces your saved files and conversation. Creating a link leaves your own address unchanged.
- The demo saves state in `localStorage`. Use Save if the browser cannot store the whole snapshot. **Clear conversation** resets the chat, mood and memory while retaining other edits.

The starter files live in `marvis/`. When opened via `file://`, the page uses an embedded copy.

```bash
npx serve .      # then open http://localhost:3000/marvis.html
```

## Picture me as… (`pictureme.html`)

Drop, paste or choose a photo. **Use camera** opens a local preview. **Take photo** and **Cancel camera** both turn the camera off. Check the crop after changing the image model or output shape. Selecting a photo or a look costs nothing.

- **Transform each** sends the cropped photo to the selected image editor once per selected look. A one-off description adds one more image.
- **Fuse** needs at least two selected looks and an empty one-off description. A text model combines the descriptions first. If it succeeds, the image editor receives the crop once per take (1, 2, 4 or 8). If writing fails, the photo stays local.
- **Enhance** is an optional paid text request when adding a look. Leave it off to save the description as written. **Stop** ignores any late response. Reopen **Add look** in this tab to resume the draft with Enhance off. A request already sent can still be billed. The meter covers images only.
- **Stop** cancels outstanding work. Replacing or removing the photo prevents old results from appearing. Retry a failed tile individually, or zoom and download a successful result as PNG.

**Models & options** shows the active IDs and rates. A custom ID takes precedence.
Clear it to return to your previous list choice or select a model to replace it.
If a list fails to load, choose **Retry model lists**. Check any unlisted ID before
rendering. The image estimate changes with the output shape when rates differ.

At startup, the browser loads image editors from `/api/v1/image-models`
(newest first) and fusion writers from `/api/v1/models`. Each render sends one
image-edit request directly to NanoGPT.

```
POST https://nano-gpt.com/v1/images/generations
{ "model": <picked image model>, "prompt": <look>, "imageDataUrl": <your cropped photo>,
  "n": 1, "response_format": "b64_json" }   ──▶  { data: [{ b64_json }], cost }
```

The browser saves the looks and selection, including an empty selection. **Share looks** creates a link with the looks, selection and model choices. It omits the photo, outputs and key. The recipient chooses whether to use the shared palette or keep their own.

```bash
npx serve .      # then open http://localhost:3000/pictureme.html
```

## Count to 100 (`count.html`)

**Count to 100** starts at 1 every time. Reaching 100 takes **99 paid generation requests plus any repair calls**. Choose both models before starting. The page locks the choices during the run.

Each step requests a patch for one file, `count`. The displayed number advances only after the result has been verified as exactly one greater than the last value.

- **Passed** means all 99 increments were verified.
- **Failed** shows the first incorrect result and the expected value.
- **Error** means a request or patch could not be completed. Check the log.
- **Stopped** means you pressed Stop or the account changed. The last verified number stays visible until you start over.

```bash
npx serve .      # then open http://localhost:3000/count.html
```

## Static site editor (`static-site.html`)

[Open the static site editor](https://255bits.github.io/patchling-examples/static-site.html) to explore Fold Press, a three-page site with shared CSS and a JSON page index. **Apply sample** runs a saved pricing-page diff through Patchling without a key. Follow the new links in the preview, inspect the changed files under **Source**, or **Undo patch**. **Export ZIP** downloads the current HTML, CSS and JSON at the archive root. Extract it and open `index.html`.

Once `pricing.html` exists, **Undo patch** restores the previous files, selection and view so you can run the sample again. Editing the source by hand clears undo. Choose **Custom goal** to keep building on the site. **Generate & apply** sends the current files and goal to NanoGPT. The key stays in the tab. Both modes apply locally without model repair. A failed patch keeps the previous files. The sandboxed preview renders passive HTML and local CSS. Export includes the source shown in the editor.

To run locally, serve the repository root with `python -m http.server` and open `/static-site.html`. The browser loads pinned modules from esm.sh (Patchling) and jsDelivr (fflate). To run the regression tests, use `cd static-site && npm ci && npm test`. The tests run offline after dependencies are installed.

## Safe migration (`safe-migration.html`)

[Open safe migration](https://255bits.github.io/patchling-examples/safe-migration.html) to move customers into a table of their own without losing an order. It is a small sample in your browser, not a live database. An invented pottery shop types the customer’s name and email onto every order. The request asks for a customers table with every order linked to it. **Apply sample** runs a diff recorded from Claude Opus through Patchling without a key. It rewrites `schema.sql` and `queries.js` and writes `migration.sql`.

The page shows the orders as they were typed in the sample file. The first click downloads about 5 MB, nearly all of it Postgres, and starts it in a worker with [PGlite](https://pglite.dev). The page then runs the migration and shows each order with its customer and total. The check in `safe-migration/check.mjs` tries the files on these 11 orders and on 17 others the model never saw. It compares every order, adds new ones and runs every query the shop uses. It also compares the tables, columns, constraints, indexes, views, triggers, functions and rights with the old and the new `schema.sql`. **Start again** goes back to the old orders.

To run locally, serve the repository root and open `/safe-migration.html`. The browser loads Patchling from esm.sh and PGlite from jsDelivr. To run the recorded diff and the check on a real Postgres in Node, use `cd safe-migration && npm ci && npm test`. The tests run offline after dependencies are installed.

## A page for everyone (`accessible-page.html`)

[Open the example](https://255bits.github.io/patchling-examples/accessible-page.html). Paper Heron, an invented lamp shop, has a page that looks good and shuts people out. **Apply sample** runs two recorded diffs through Patchling without a key. Claude Opus wrote them. The page checks the first version and the page after each diff, and shows the message of each check. Switch between the versions to see whether anything moves.

The check runs in your browser, in frames 1200 and 390 px wide:

- [axe-core](https://github.com/dequelabs/axe-core) 4.14.1 looks for known problems and weak contrast.
- No word or picture may move more than 4 px. Words, buttons and form fields may change their colour by 110 of 255 steps, all else by 15.
- Words and form fields keep their font, size, weight, slant and shadow. Filters and opacity stay the same on words, pictures and form fields.
- Every picture must load.
- Every form field needs an edge of 3 to 1. The check only learned this after the first diff was recorded, so the first request did not mention it.
- The focus must reach everything a mouse can use, and a line of 3 to 1 must show where it is. This runs at 1200 px only.
- The links in the menu need a contrast of 4.5 to 1 when the focus opens it, and a click by script on each basket button must put that lamp in the basket line. Both run at 1200 px only.

When the diffs were recorded, a program drove a real Chrome. It also pressed Tab and Enter, pointed at the menu with a mouse and compared screenshots point by point. A web page cannot do that, so those parts are not repeated. The page moves the focus with a script and reads the styles. It does not compare underlines, letter spacing, rounded corners, box shadows, background pictures, the drawing inside an icon, the small shapes that the style sheet draws or the look of the open menu. No check replaces a person with a screen reader.

The project lives in `accessible-page/sample/`, next to `round-1.diff` and `round-2.diff`. The browser loads Patchling from esm.sh, and axe-core from jsDelivr when you start the sample. `test/accessible-page.test.mjs` runs offline with the other core checks.

## Row guard (`row-guard.html`)

[Open the row guard](https://255bits.github.io/patchling-examples/row-guard.html) to close the leaks in the database of Plotmates, an invented app for people who share a garden plot. **Check the database** runs its SQL migrations in a new Postgres in your browser. Then a signed-out visitor and three people try to read, change, add, hand over and empty what is not theirs, to attach triggers, to set back the counters that number new rows and to use the number of the next row. People also do their everyday work, which must still succeed. The grid shows each attempt. Choose a cell to see its SQL and what Postgres did.

**Apply diff 1**, **2**, **3** and **4** run saved diffs through Patchling without a key, and the check runs again after each one. The diffs were recorded from Claude Opus. The check was made stricter three times, each time after a diff had passed it. Diff 1 passed a check that did not empty whole tables. Diff 2 passed one that did not try triggers and counters. Diff 3 passed one that did not try to use the number of the next row, which makes the next person’s new row fail. So the page finds leaks after each of them, and diff 4 closes the last ones. A pass covers only what the check tries, so a person should still read the policies.

[PGlite](https://pglite.dev/) 0.6.4 comes from jsDelivr. The first check downloads about 5 MB. Later checks use the browser's cache. `row-guard/check.mjs` holds the check, `start/` the project and `replies/` the four recorded answers.

To run locally, serve the repository root with `python -m http.server` and open `/row-guard.html`. `test/row-guard.test.mjs` needs no packages and uses a stand-in for Postgres. To run all recorded diffs in a real Postgres, use `cd row-guard && npm ci && npm test`. The tests run offline after dependencies are installed.

## Relevance filter (`relevance.html`)

An opt-in step in front of diff and apply. `filterRelevant` (JavaScript) and
`filter_relevant` (Python) ask a cheap model, once per file, whether that file
is relevant to the task. A clear “no” drops a file. A “yes” keeps it. An
unclear or missing answer also keeps it, marked **keep?** for review.
The default request uses prompt version 4, model
`tencent/hy4-flash`, up to 1,024 output tokens and reasoning effort `none`.
The cache key includes the file path, model and effort. Compare the kept files
with the hand labels and inspect any misses before requesting an edit.

For the 12 editing tasks, the **Edit the kept files** panel passes that map to
`<describe-change>` and fills the goal with the selected task. Generate a
diff, inspect the proposed file contents, and choose **Apply changes** or
**Discard**. **Undo** restores the prior kept-file map. Selecting another task
or rerunning the filter closes the previous editor. The sample corpus stays
available for repeat runs. Shelf’s `path-not-content` exercise is filter-only.
It checks whether two identical files get different decisions based on their paths.
Choose `usd-prices` to continue through an edit.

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
installed and `PATCHLING_LLM_API_KEY` set. Add `--apply` to generate a diff
and run smartapply on the kept files in memory. The sample tree stays unchanged.
Details and the score JSON shape are in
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
- `comic.html` — the AI-liftoff comic; the whole page is drawn in one `ideogram/v4.6` render via NanoGPT.
- `comic/` — the seed comic project (`config.json` art direction + `panels/*.json`).
- `marvis.html` — chat with MARVIS, edit its personality and theme, draw a portrait with `recraft/v4.1/flash/v2/text-to-image`, or save and share a snapshot.
- `marvis/` — the seed MARVIS project: story files (`soul.md`, `mood.md`, `memory.md`, `portrait.md`, `talkingto.md`, `chat.md`) + config files (`config.json`, `brief.md`, `style.css`) that drive name/copy, the prompt, and the page theme.
- `pictureme.html` — the single-file "picture me as…" image toy: drop one photo, restyle it across a grid of looks (or fuse them), live model pickers from NanoGPT, share-by-URL looks palette.
- `count.html` — the count-to-100 reliability loop (diff → apply → verify n+1, pass / fail / stop).
- `safe-migration.html` — a recorded diff that gives a shop’s customers their own table, with a check in a real Postgres.
- `safe-migration/` — the sample shop, the diff, the check and its tests.
- `accessible-page.html` — two recorded diffs that make a shop page accessible, with a check that runs in the browser.
- `accessible-page/` — the sample shop, the two diffs and the check.
- `row-guard.html` — the database check with four recorded patches (Postgres in a worker, grid of attempts, message of the check).
- `row-guard/` — the Plotmates migrations and promises, the check, and the recorded replies.
- `relevance.html` — walkthrough of the opt-in relevance filter (`filterRelevant` / `filter_relevant`): one cheap yes/no per file, then diff and apply on the kept files.
- `relevance/` — the filter implementations, runnable JS and Python examples, the hand-labeled corpus, and three sample projects (`shelf`, `ink`, `pantry`).
