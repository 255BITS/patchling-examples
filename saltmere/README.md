# The Bells of Saltmere

[Play](https://255bits.github.io/patchling-saltmere/play/) · [Try the patch](https://255bits.github.io/patchling-saltmere/#patch) · [Watch the films](https://255bits.github.io/patchling-saltmere/#films) · [Get the source](https://github.com/255BITS/patchling-saltmere)

![A fight at Bell Bridge](../brand/covers/saltmere.webp)

This idle strategy RPG runs Odin WebAssembly in your browser. You choose which commander gets the equipment, decide how to deploy and watch the company fight. On a fresh game, try **High Road → Open Line → Shop → Linn → Oil Flask**. Preview the decision before spending Gold.

## Apply a real edit

1. Open the [recorded motion pass](https://255bits.github.io/patchling-saltmere/#patch) and pause on Odo's fireball.
2. Choose **Apply patch**. Patchling for JavaScript matches the saved diff against two original Odin files in memory. The example checks both SHA-256 digests.
3. Switch between **Before** and **After** at the same moment. The footage is recorded from two builds with only the projectile renderer changed. The patch also lets a promoted commander's cape follow their heading.

To run the Python CLI version with [uv](https://docs.astral.sh/uv/), clone the source and replay the same diff. No key is needed.

```bash
git clone --depth 1 https://github.com/255BITS/patchling-saltmere.git
cd patchling-saltmere
uv run --no-project --no-env-file --with patchling==0.9.9 python tools/replay.py
```

## Follow the loop

[bootstrap.sh](https://github.com/255BITS/patchling-saltmere/blob/main/bootstrap.sh) sets up a studio. [run.sh](https://github.com/255BITS/patchling-saltmere/blob/main/run.sh) asks Patchling for one focused change at a time. It checks the candidate with the Odin compiler, Python simulations, ParticleGAN training and browser playtests. An edition has to pass before it replaces the previous one.

The [walkthrough](https://github.com/255BITS/patchling-saltmere/blob/main/docs/loop.md) follows a failed match through a successful correction. The [network explorer](https://255bits.github.io/patchling-saltmere/play/networks/#teams) lets you repeat the same starts with one army's trained tactics switched off.

The complete [game and films](https://github.com/255BITS/patchling-saltmere/releases/tag/edition-2) live in a separate repository so this gallery stays small. The recorded example, play and simulation comparisons run without model calls. Generating another edition uses paid services.
