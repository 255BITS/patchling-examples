# Make a game from one sentence

Describe a game. A model writes it, Chromium plays it, and the model fixes what went wrong
with Patchling diffs. The game is finished when its winning keys win again on a fresh page.

```sh
node make-game.mjs "A frog crosses a pond at night"
```

![The Lantern Harbor title screen and its ending](lantern-harbor.jpg)

## Try it without a key

Use the Node version in [Patchling's requirements](https://github.com/255BITS/patchling#choose-a-runtime).

```sh
cd make-game
npm ci
npx playwright-core install chromium
node make-game.mjs --offline
```

This replays a recorded run of *Lantern Harbor*, written by GPT-6.3 Astra. It takes under a
minute and sends nothing to a model.

1. The first version looks finished, but its test player gets stuck on the beach. Three lines
   of the report fail.
2. The recorded diff changes 12 places in the page. It corrects the test player, which turned
   for the boathouse one tile too early, and draws a trail that shows the way.
3. Chromium plays the new version. The test player wins in 47 seconds of game time, and its
   recorded keys win again.

Open `runs/lantern-harbor/game.html` to play it yourself.

## Make your own

Set `PATCHLING_LLM_API_KEY` to a [NanoGPT](https://nano-gpt.com/api) key. `NANOGPT_API_KEY`
also works. Your sentence, the game and pictures of it go to the model, and each request is
billed. Games cost about $0.10 to $2 in Nanoodle's tests, where this loop comes from.

```sh
node make-game.mjs "A frog crosses a pond at night"
node make-game.mjs --change "Add a second pond with ice" --out runs/a-frog-crosses-a-pond-at-night
```

The frog game took 11 minutes and about $1 with the default model, Gemini 4 Helium. Few models can write a whole game. Kimi K3.1 Pro
(`moonshotai/kimi-k3.1-pro`) and GPT-6.3 Astra (`openai/gpt-6.3-astra`) also finished the
games in Nanoodle's tests. Choose one with `--model`.

## What is checked

The page gets a virtual clock and fixed random numbers, so minutes of play take seconds and
every run gives the same result. No model judges the game.

| Check | What has to happen |
| --- | --- |
| It runs | The page loads without errors, paints its canvas and moves by itself. |
| It answers | The arrow keys change something after Enter and Space. |
| It can be seen | The game draws its whole map, and every character with its animation. |
| Its plays pass | The model writes 4 to 6 scripted plays, such as walking into a wall or losing. |
| It can be won | An autopilot wins by pressing keys. Those keys win again without the autopilot. |

Every failure goes back to the model with a picture of the playtest. If a part of a diff does
not fit, the other parts still go in. A diff that lowers the score or touches another file is
not kept. Either way the model hears what went wrong. After four patches the run stops with its best version. `--rounds` changes that.

These checks show that a game works. Whether it is fun is for you to find out.

## What you get

| File | |
| --- | --- |
| `game.html` | The game in one file. Its security policy blocks every network request. |
| `map.jpg`, `cast.jpg` | The whole map, and every character with its animation. |
| `report.txt` | The last playtest. |
| `patches/` | Every version, diff and report, also those that were not kept. |

## Before you run it

The game is code that a model wrote. Chromium's sandbox stays on while it is played, and
requests are refused. Some Linux systems do not let Chromium start its sandbox. The script then
stops and says so. Run it in a container there, with `MAKE_GAME_IN_CONTAINER=1`.

## Test

```sh
npm test
```

Set `CHROME_BIN` to a Chromium program to include the two tests that play the recorded game.

`play-kit.mjs` comes from the Game step of [nanoodle](https://github.com/nanoodlecom/nanoodle-js)
under its [MIT license](play-kit-LICENSE.txt). To connect a game to music, pictures and 3D
models, use that step in the [Nanoodle editor](https://nanoodle.com).
