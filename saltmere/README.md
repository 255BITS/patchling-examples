# The Bells of Saltmere

[Play](https://255bits.github.io/patchling-saltmere/play/) · [Try the patch](https://255bits.github.io/patchling-saltmere/#patch) · [Watch the films](https://255bits.github.io/patchling-saltmere/#films) · [Get the source](https://github.com/255BITS/patchling-saltmere)

![A fight at Bell Bridge](../brand/covers/saltmere.webp)

This idle strategy RPG runs Odin WebAssembly in your browser. You choose which commander gets the equipment, decide how to deploy and watch the company fight. On a fresh game, try **High Road → Open Line → Shop → Linn → Oil Flask**. Preview the decision before spending Gold.

## Try two scripts and two endings

Give the author two briefs. The first describes the rules every version of your game should share. The second tells it how to read the last playtest, change a decision and prove the change helped. Keep the accepted game and the report. They become the starting point for the next run.

[![One bootstrap creates the game. Each new edition picks an improvement, patches a copy and tests it. Feed accepted results into the next run.](https://255bits.github.io/patchling-saltmere/images/loop.svg)](https://gptdiff.255labs.xyz/examples/saltmere/)

The [illustrated guide](https://gptdiff.255labs.xyz/examples/saltmere/) explains each step. Try the [small practice game](https://github.com/255BITS/patchling-saltmere/tree/main/mini) from a new directory with [uv](https://docs.astral.sh/uv/). Its prepared patches use the real CLI without a key.

```bash
git clone --depth 1 https://github.com/255BITS/patchling-saltmere.git
cd patchling-saltmere/mini
uv run --no-project --no-env-file --with patchling==0.9.10 bash -e <<'PLAY'
./bootstrap.sh
./run.sh
cp -R . ../sprint
./run.sh
(cd ../sprint && FINISH=sprint ./run.sh)
PLAY
```

[Bootstrap](https://github.com/255BITS/patchling-saltmere/blob/main/mini/bootstrap.sh) gives you three formations and three routes. [Run](https://github.com/255BITS/patchling-saltmere/blob/main/mini/run.sh) improves one formation at a time. A [fixed referee](https://github.com/255BITS/patchling-saltmere/blob/main/mini/lab.py) plays all nine matchups. The first game leaves Twin Mills unwinnable. By the last round, each route has a different sole winner.

The two final games both pass. One wins at Gull Abbey with 14 points. The other wins with 19 but leaves the same formation much weaker at Bell Bridge. Try `python3 lab.py play` in each directory and pick the style you prefer.


## Apply a real edit

[![Before, the fireball appears beside Odo’s face. After, it leaves the tip of his staff.](https://255bits.github.io/patchling-saltmere/images/fireball-release.jpg)](https://255bits.github.io/patchling-saltmere/#patch)

1. Open the [recorded motion pass](https://255bits.github.io/patchling-saltmere/#patch). Both builds open on the same frame. Look at the tip of Odo’s staff.
2. Pick **Flight** to see the new sparks, then **Impact** to see how far they fall. **Play both** follows the two shots together at quarter speed.
3. Choose **Apply patch**. Patchling for JavaScript matches the saved diff against two original Odin files in memory. The example checks both SHA-256 digests.

Only the projectile renderer differs between the recorded builds. The full patch also lets a promoted commander’s cape follow their heading.

To run the Python CLI version with [uv](https://docs.astral.sh/uv/), clone the source and replay the same diff. No key is needed.

```bash
git clone --depth 1 https://github.com/255BITS/patchling-saltmere.git
cd patchling-saltmere
uv run --no-project --no-env-file --with patchling==0.9.10 python tools/replay.py
```

## Inside the full game

[bootstrap.sh](https://github.com/255BITS/patchling-saltmere/blob/main/bootstrap.sh) sets up a studio. [run.sh](https://github.com/255BITS/patchling-saltmere/blob/main/run.sh) asks Patchling for one focused change at a time. The author gets fresh context on every call. Separately, Python trains 40 ParticleGAN networks against the compiled Odin simulation. The studio checks both the battles and the browser interface. An edition has to pass before it replaces the previous one.

The [walkthrough](https://github.com/255BITS/patchling-saltmere/blob/main/docs/loop.md) follows a failed match through a successful correction. The [network explorer](https://255bits.github.io/patchling-saltmere/play/networks/#teams) lets you repeat the same starts with one army's trained tactics switched off.

The complete [game and films](https://github.com/255BITS/patchling-saltmere/releases/tag/edition-2) live in a separate repository so this gallery stays small. The recorded example, play and simulation comparisons run without model calls. Generating another edition uses paid services.
