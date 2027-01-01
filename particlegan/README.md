# Train a ParticleGAN from one sentence

Describe something. Patchling writes a simulation that makes the training data, designs two networks in
[HNDL](https://github.com/HyperGAN/HNDL), trains them with
[ParticleGAN](https://github.com/HyperGAN/ParticleGAN) and builds a page that runs
the trained generator in your browser.

```sh
python train-particlegan.py "The way an ocean moves suitable for level design."
```

Play with three results. Each one runs its network in your browser, with no key.

- [Moving water for a game level](https://255bits.github.io/patchling-examples/particlegan/demos/ocean/)
- [Floor tiles for a dungeon](https://255bits.github.io/patchling-examples/particlegan/demos/moss/)
- [Firelight for a night scene](https://255bits.github.io/patchling-examples/particlegan/demos/campfire/).
  An unpublished Rust version of this script made this one.

These three learned from formulas, which is how the script worked before it asked for simulations.

## Set up

Use Python 3.11 or newer on Linux, in a virtual environment. A CUDA GPU is optional
but training is much slower without one.

```sh
cd particlegan
python -m pip install -r requirements.txt
python -m playwright install chromium
```

Try the whole path without a key first. This trains the small starter project and
opens its demo. It sends nothing to a model.

```sh
python train-particlegan.py --offline --steps 400 --out runs/starter
```

For your own direction, set `PATCHLING_LLM_API_KEY` to a
[NanoGPT](https://nano-gpt.com/api) key. `NANOGPT_API_KEY` also works. Your direction
and the project files go to the model, and each request is billed. The log shows the
tokens used by each one.

The default model is Gemini 4 Helium at low reasoning effort. On the ocean direction
low effort answered in 21 seconds with 3,000 tokens. The model's own setting took
272 seconds and 49,000 tokens on a similar request. Low effort makes more mistakes,
and the checks send them back. Change either with `--model` and `--effort`.

## What happens

Each patch edits a copy of the [starter project](starter), which already works.
A patch counts only if it passes a check. If it fails, the reason goes back to the
model as the next request.

| Step | Patchling edits | The check |
| --- | --- | --- |
| 1. data | `data.py` | The data comes from a simulation or from real records, not a formula. Samples have the right shape and range, differ from each other, and loop and tile where the file says they do. Then the model looks at a picture of them and fixes what it sees. |
| 2. networks | `generator.hndl`, `critic.hndl`, `training.json` | HNDL resolves every shape. A short training run has to beat the current pair by 10%, because repeated runs of one pair differ by up to 9%. If none does, the current pair stays. |
| 3. train | nothing | ParticleGAN trains the pair and keeps the best of 12 checkpoints. A weak score sends step 2 another round. |
| 4. demo | `demo.js`, `demo.css` | Chromium opens the page on a desktop and a phone screen and uses every control. Then the model looks at the screenshots and improves the page twice. |

The run folder is the finished website. It also holds every patch in `patches/`,
next to the reason each rejected one was sent back. Upload the folder to any static
host, or open it again later:

```sh
python -m http.server --bind 127.0.0.1 -d runs/the-way-an-ocean-moves-suitable
```

To redo part of a run, name the step to start from. Later steps run again too.

```sh
python train-particlegan.py --out runs/the-way-an-ocean-moves-suitable --from demo
```

## Where the data comes from

A network that repeats a formula is worth less than the formula, which is smaller and exact. So
`data.py` has to build its samples in a way nobody could write down in one line:

- **A simulation.** `start` sets up random conditions, `step` lets the parts act on each other, and
  `finish` turns the result into a sample. Smoke rises and curls, people lock themselves out, water
  finds its way downhill.
- **Real records.** `RECORDS` lists places, and the script downloads their real heights from
  [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), anywhere on Earth. That is the only
  source for now. A simulation can run on top, such as rain on a real island.

The script checks this. It blanks the records and expects the samples to change. In a simulation it
nudges one number halfway through and expects other numbers to react, which never happens in a formula
drawn over time. The check catches an honest mistake. It can be fooled, so look at `data.py`.

The simulation runs once, before training, and the samples are kept in `bank/`. The page does not need
that folder. A third of the samples are never trained on, only scored against, and with real records
they come from places the network never saw.

Three examples written by hand need no key. Only the smoke trains well:

```sh
python train-particlegan.py --offline --data examples/land.py --out runs/land
```

| File | Sample | Made from | After 2,000 steps |
| --- | --- | --- | --- |
| [`land.py`](examples/land.py) | Height, rivers and forest of an island | 187 real islands, then simulated rain and tree growth | Poor. The islands turn into smooth blobs |
| [`smoke.py`](examples/smoke.py) | A plume bending in gusts, as a loop | A fluid simulation | Good. Score 0.15, and no copies |
| [`logins.py`](examples/logins.py) | A week of sign-ins at a company, with an intruder | Simulated staff, servers, help desk and intruder. No real company | Failed. Weekdays show, the intruder is a smudge |

Ragged coasts, lone dots and layers that are only on or off are too fine for a network this small. From the sentence
"Island terrain for art direction, with height, rivers and forest as separate layers that agree.", the model
wrote softer layers over 66 real islands, and that trained better: believable islands, but 9% of them sit close to
one it trained on. More places should lower that.

With real records, the page names the surveys that made them under "How it was made". Keep that credit
when you publish the page.

## Is the network worth it?

You could also ship the samples themselves. After training, the log and `train.json` compare the two:

- `bank` is the score of the training samples. A network rarely beats it.
- `blend` scores what the network draws halfway between two particles, and `crossfade` scores the
  average of two samples. This is where a network can win: between two samples there is nothing to ship.
- `copies` is the share of generated samples that lie closer to a training sample than all but 1% of the
  held-out ones do. Far above 1% means that the network repeats its training data. `nearest.png` shows the closest pairs.

## Read the score

The score compares generated samples with real ones that were kept out of training: the measures from
`data.py`, random projections of the pixels, the detail across space and time, and how
well the edges of a tile meet.
0 is a perfect match. The log prints what two real batches score, which is the best
you can expect. Still images train quickly. Clips have more to learn, so if one looks
grainy, repeat the training with more steps:

```sh
python train-particlegan.py --out runs/the-way-an-ocean-moves-suitable --from train --steps 5000
```

The score measures likeness to what `data.py` makes. It cannot tell you whether
`data.py` captures your direction, so look at `sheet.png` too. Compare scores only between
runs on the same `data.py`, because each dataset has its own scale.

## Tiles without seams

Convolutions normally pad an image with zeros, so a generated tile gets a visible
border. When `data.py` says rows and columns wrap, the run starts from
[`generator-wrap.hndl`](starter/generator-wrap.hndl). It defines a small HNDL macro
that pads each side with the opposite edge. On ocean tiles, with the same layers otherwise,
this cut the seam error from about 4.0 to 0.5 after 600 steps, averaged over three and four runs.

Hard-edged stones trained best with plain upsampling and smooth waves with bilinear. HNDL's
bilinear `upsample` does not wrap, so
[`generator-wrap-smooth.hndl`](starter/generator-wrap-smooth.hndl) builds one that does. The
network step tries both files and starts from the better one.

## Data a small network can learn

These notes come from the earlier demos, whose data was a formula. The first ocean sampler started every wave at a random position. A tile that wraps and
loops looks the same wherever it starts, so the network spent its effort on shifted copies
and mostly drew blobs, even after 5,000 steps. With the main waves fixed in place and one wind
steering all of them, clear travelling swells appeared after 600 steps. The data prompt
now asks for both in looping clips. A simulation loops when whatever drives it repeats once per clip, and friction makes it
forget how it started. Still tiles trained well with random positions, so there
the prompt asks for varied layouts instead.

## In the browser

A large line at the top shows the command that made the page. `gan.js` runs `model.onnx` with ONNX Runtime Web on the visitor's CPU. Before the
demo starts, it checks that the browser reproduces a sample PyTorch computed.
`demo.js` gets a small API: pick one of the learned particles by its measures, blend
two particles, generate a sample and read it smoothly between frames and across
tile edges.

The page loads ONNX Runtime and three.js from jsDelivr. A content security policy
blocks every other site.

## Before you run it

`data.py` is Python written by a model, and it runs on your computer. The script
allows only `math` and `torch`, refuses file access and removes keys from the
environment first. `data.py` cannot download anything. It lists places as plain numbers, which are read
without running it, and [`sources.py`](sources.py) fetches them from one fixed address. That catches mistakes. It is not a sandbox. Use a container for
directions or models you do not trust.

## Test

From the repository root, without a key or a GPU:

```sh
python -m unittest discover -s test -p 'test_particlegan.py'
```

Tests that need a package you have not installed are skipped.
