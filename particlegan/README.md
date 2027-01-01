# Train a ParticleGAN from one sentence

Describe something. Patchling invents the training data, designs two networks in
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
| 1. data | `data.py` | Samples have the right shape and range, differ from each other, and loop and tile where the file says they do. Then the model looks at a picture of them and fixes what it sees. |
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

## Read the score

The score compares generated samples with fresh real ones: the measures from
`data.py`, random projections of the pixels, the detail across space and time, and how
well the edges of a tile meet.
0 is a perfect match. The log prints what two real batches score, which is the best
you can expect. Still images train quickly. Clips have more to learn, so if one looks
grainy, repeat the training with more steps:

```sh
python train-particlegan.py --out runs/the-way-an-ocean-moves-suitable --from train --steps 5000
```

The score measures likeness to `data.py`. It cannot tell you whether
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

The first ocean sampler started every wave at a random position. A tile that wraps and
loops looks the same wherever it starts, so the network spent its effort on shifted copies
and mostly drew blobs, even after 5,000 steps. With the main waves fixed in place and one wind
steering all of them, clear travelling swells appeared after 600 steps. The data prompt
now asks for both in looping clips. Still tiles trained well with random positions, so there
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
environment first. That catches mistakes. It is not a sandbox. Use a container for
directions or models you do not trust.

## Test

From the repository root, without a key or a GPU:

```sh
python -m unittest discover -s test -p 'test_particlegan.py'
```

Tests that need a package you have not installed are skipped.
