"""Turn one sentence into a trained ParticleGAN and a browser demo.

    python train-particlegan.py "The way an ocean moves suitable for level design."

Patchling edits a small working project in three steps. Each edit has to pass a check,
and a failed check goes back to the model as the next request.

    data      data.py         simulates the training set   check: a real simulation or real records, range, loops
    networks  *.hndl          designs both networks        check: HNDL shapes, then a trial run
    train                     trains ParticleGAN, no model involved
    demo      demo.js, .css   builds the page              check: a real browser uses every control

Everything lands in one folder that any static web server can host.
"""
import argparse
import contextlib
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import subprocess
import sys
import threading
import time
from urllib.parse import urlparse
import webbrowser

HERE = Path(__file__).resolve().parent
MODEL = "google/gemini-4-helium"
STAGES = ("data", "networks", "train", "demo")
MARGIN = 0.9  # New networks must cut the trial score by 10%. Repeated trials of one pair differ by up to 9%.
STEPS = 2000
SAMPLES = 4096
GOOD_SCORE = 0.45  # Above this, the networks get one more round with the full run's evidence.

DATA_GOAL = """\
Direction from the user: "{direction}"

This project trains a small GAN on that direction and shows it in a browser. data.py makes the training
set. Rewrite data.py for this direction.

The training set must be worth having. Nobody needs a network that repeats a formula, because the formula
is smaller and exact. So do not write an expression for how the result looks. Model what causes it and let
the result emerge, in ways you could not have written down. In order of preference:
1. Real records from RECORDS, with a simulation running on top of them.
2. A simulation: start from a random state and let its parts act on each other for many steps. Use the real
   mechanism behind the direction, such as fluid flow, erosion, growth, springs, heat, traffic, queues, or
   people with habits who react to each other.
Sums of waves, noise functions, drawn shapes and parameters moved by a clock are formulas, even inside
step(). A check nudges one number in the state halfway through. If no other number ever reacts, it sends
data.py back.

First decide what ONE sample should be so that it is useful for the purpose in the direction. If the
direction is about motion, make the channels consecutive frames of a clip that loops. If it is about
a place or a surface, prefer tiles whose edges wrap so they can be repeated, unless it has a natural
border, like an island. If several things describe one place, give each its own channel so that they agree.
If it is about color, use AXIS = "rgb".

Keep this contract:
- TITLE: 2 to 4 plain words. SUMMARY: one plain sentence saying what a sample is.
- SHAPE = (channels, height, width). 32x32 trains best. Height and width can be any multiple of 8 from 16
  to 64. Use at most 16 channels. For a clip start with 8 frames: the page blends between them, and 16
  took about twice as many steps to learn.
- AXIS: "frames", "rgb", or a list naming each channel.
- WRAP = (channels, rows, columns): True only where the last index really continues into the first.
- RECORDS: real data by name, written out as plain values, or {{}}. The script downloads it. There is one source:
  ("terrain", latitude, longitude, side in km) gives a 128x128 tensor of real heights in meters, north at the
  top, anywhere on Earth. The sea floor is negative. List 60 or more different places that do not overlap
  when you use it. Every fifth one is kept for the score.
- STEPS: how many times step() runs, 20 or more. 0 only if RECORDS need no simulation.
- start(n, records, generator, device) returns the state of n independent runs: a dictionary of tensors whose
  first dimension is n. records holds {{name: tensor}}, without the places kept for the score.
- step(state, i, generator) returns the state after one step. Vectorize over n. Loops over cells or people
  are too slow. All the samples are made once, before training, and may take up to 20 minutes.
- finish(state) returns a float32 tensor (n, *SHAPE) within [-1, 1], with a standard deviation of 0.25 to 0.6
  and little clipping. Simulate at up to twice the output size and average down for clean detail.
- Pass generator= and device= to every random call. Keep the simulation stable for every starting state:
  limit the time step, and clamp what can grow.
- The network sees only this distribution. Vary the causes, such as wind, heat or how busy a day is, so that
  the samples differ in ways a user would want to choose between, and make the extremes clearly different.
  Across eight samples a viewer should see at least five that are plainly different at first glance.
- Keep each sample simple enough for a small network: a few large structures with some detail, not noise.
  Thin lines and details need at least 2 pixels. Lone dots and layers that are only on or off came out as
  smudges, so give every layer soft values in between, and let the background vary too, like the depth of a sea.
- measure(x) returns 2 to 4 named numbers per sample, computed from the pixels alone, that a user
  would steer by. Use short everyday names. They become sliders. They must not be redundant.
- Import only math and torch. No files, no network.

To make a simulation loop, repeat what drives it exactly once per clip, such as a gust, a pulse of heat or a
drip. Add enough friction or cooling that it forgets how it started. Run several periods, then record frames
only in the last one. The starter does this. Fixed timing also helps the network: a clip that starts at a
random moment looks the same to a viewer, but the network has to learn every shift, and it blurs them together.

The attached picture is the current data. A clip fills a row, with its frames left to right. Still
samples sit side by side."""

DATA_REVIEW = """\
Direction from the user: "{direction}"

data.py passes its checks. The attached picture shows what it really produces.
{columns} Its numbers: {numbers}

Look at the picture as the person who gave the direction. Is it recognizable? Do the samples differ
in ways that matter? Is anything washed out, noisy, too uniform or physically wrong? Patch data.py to
fix the most important problems. Change the causes, not the picture: if something looks wrong, its
mechanism or its settings are wrong. If samples are looping clips and what drives them starts at
a random moment, fix the start. If many samples look alike or share one layout, widen the
range of the causes, such as more directions, strengths or places. Keep SHAPE and the
contract described in its comments. If the picture already serves the direction,
make only small changes and keep the large shapes."""

NETWORK_GOAL = """\
generator.hndl and critic.hndl define a GAN in HNDL. training.json sets its size. Improve them for the
training set below. The generator maps [B, z_dim] to [B, {shape}]. The critic maps that to [B, 1].

{baseline}

HNDL reference. One operation per line, applied to the current tensor. Omit a size to have HNDL infer
it from the contract, as the first linear and the last layer do now.
  linear(features, bias=True)            reshape(channels, height, width)      flatten()
  conv(channels, kernel_size=3, stride=1, padding=1, groups=1, bias=True)
  conv(channels, policy="down2")         halves height and width (kernel 4, stride 2, padding 1)
  deconv(channels, policy="up2")         doubles height and width, but adds checkerboard grain
  upsample(2, mode="bilinear")           or mode="nearest"
  resblock(channels, stride=1, norm="batch_norm")
  batch_norm()  relu()  leaky_relu(0.2)  silu()  gelu()  tanh()  avg_pool(2, stride=2)  global_avg_pool()
  a = conv(...)  then  add(a, b)  or  concat(a, b, axis=1)  for branches. Pass a tensor first to use it:
  conv(a, 64, kernel_size=3, padding=1). def makes a macro, and x is the input. Comments start with #.

What is known about training this GAN (ParticleGAN, recipe unified_v21, normalized optimizer steps):
- batch_norm in both networks keeps it stable. Removing it made earlier runs diverge. Do not put it on
  the generator's last layer or the critic's first layer. Use bias=False before it.
- End the generator with tanh() and the critic with a plain linear.
- Keep at least one hidden convolution at full size before the output. Without it, samples were grainy.
- wrap() and grow() are not operators. They are macros that some generators define at the top, for data whose
  rows and columns both wrap. Without that definition, use padding=1. HNDL has no padding_mode.
- If rows and columns wrap, keep the generator's wrap() padding before every convolution. It cut the
  seam error about 8 times on ocean tiles. Do not use it in the critic, where it made training worse.
- On tiles that wrap, use grow() from the current generator if it is there, and never
  upsample(mode="bilinear"). That one does not wrap, and it left speckles in the corners.
- On smooth data that does not wrap, upsample(2, mode="bilinear") followed by conv scored better than
  deconv in fewer steps.
- z_dim 16 to 128, num_particles 256 to 4096 (each particle becomes one choice in the demo),
  batch_size 32 to 256. The generator may have up to 1,500,000 parameters and the critic 4,000,000.
- Speed matters. A wider or deeper network gets fewer useful updates in the same time.

Change what this particular data needs and keep the rest. Explain each network in its comments.
Edit only generator.hndl, critic.hndl and training.json.

The training set, for reference (do not edit it):
{data}

The attached picture shows samples from data.py, marked real, and generated ones if there are any."""

DEMO_GOAL = """\
Direction from the user: "{direction}"

A GAN was trained for this direction and runs in the browser. Rewrite demo.js and demo.css as the
finished demo: a page the person who gave the direction would want to use, for the purpose they named.
Show the generated samples as the thing itself, large and in motion where they move, not as a grid of
thumbnails. Then add the few controls that purpose needs. If the direction names a use, make that use
possible in the demo, including taking a result away as a file if that would help.

demo.js must export: export default async function demo({{ gan, root }})
  root is an empty <main id="demo"> that fills the page below a thin header. The header already shows
  the title, model facts and source, and a large line below it shows the command that made the page.
  Do not repeat them.

gan is the trained generator:
  gan.channels, gan.height, gan.width   sample size. gan.axis is {axis}. gan.wrap is {wrap}.
  gan.count                             number of particles ({count}), the codes the GAN learned
  gan.latent(i)                         code of particle i (Float32Array)
  gan.mix(a, b, t)                      blend two codes, for smooth change from one sample to another
  gan.measures                          [{{ name, min, max, values, percentiles }}], one entry per measure
  gan.find({{ name: p, ... }}, skip = 0)  the particle nearest to those percentiles, each p from 0 to 1.
                                        skip = 1, 2, ... gives other close matches
  await gan.generate(code)              Float32Array of channels * height * width values, about -1 to 1.
                                        Takes roughly {ms} ms. Call it when the code changes, not every
                                        frame. Animate by reading a finished sample over time.
  gan.field(sample)                     returns f(channel, row, column), which accepts fractions, blends
                                        neighbors, and repeats on axes that wrap. Use it for smooth motion
                                        between frames, for resampling and for tiling.
Measures: {measures}

Rules
- Plain JavaScript module, no build step. You may import three from 'three' and helpers from
  'three/addons/...'. Nothing else can load: no fonts, images or requests from other sites.
- Every shape on screen that stands for the trained subject must come from gan.generate. Do not
  imitate it with your own formula.
- Moving from one sample to another should be smooth. Blend the codes with gan.mix over a second or so,
  or crossfade two fields.
- Works at 1280x800 and at 390x844 without horizontal scrolling. Controls must not cover the subject's
  center. Text is at least 14px with strong contrast. Label every control in plain words, and give
  sliders their name and current value.
- The first view must look good before anyone touches it. Give it light, depth and color that suit the
  subject. Keep animation smooth on a laptop: at most about 20,000 vertices updated per frame.
- Handle resizing. Respect prefers-reduced-motion by slowing motion, not removing it.
- Only show numbers that come from the data. Do not claim physical units.

The training set, for reference (do not edit it):
{data}

The attached picture compares real samples with generated ones."""

DEMO_REVIEW = """\
Direction from the user: "{direction}"

demo.js and demo.css pass the browser checks. The attached screenshots show the page at 1280x800 and
at 390x844, taken after a few seconds. Look at them as the person who gave the direction.

Is it clear at a glance what this is and what to do with it? Does the subject look like what they
asked for? Look for: a bad camera angle or scale, flat lighting, muddy colors, harsh edges or gaps
between tiles, controls that overlap or are cut off, text that is hard to read, wasted space.
Patch the most important problems. Keep everything that works, and keep these facts in mind:
{facts}"""


class Stop(SystemExit):
    """End with a plain message."""


def say(text):
    print(text, flush=True)


# --- Patchling ---------------------------------------------------------------

def provider(model, effort=None):
    """Settings for each request. The key stays in this process."""
    from patchling.core import resolve_api_key, resolve_base_url

    base = resolve_base_url()
    key = os.environ.get("PATCHLING_LLM_API_KEY")
    if not key and urlparse(base).hostname in ("nano-gpt.com", "www.nano-gpt.com"):
        key = os.environ.get("NANOGPT_API_KEY")
    key = key or resolve_api_key()
    if not key:
        raise Stop("Set PATCHLING_LLM_API_KEY to a NanoGPT key, or add --offline to train the starter project.")
    settings = {"model": model, "base_url": base, "api_key": key, "timeout": 600}
    return {**settings, "reasoning_effort": effort} if effort else settings


class Studio:
    """One run: its folder, its model settings and the record of what changed."""

    def __init__(self, folder, direction, model, effort, offline):
        self.folder, self.direction, self.offline = folder, direction, offline
        self.provider = None if offline else provider(model, effort)
        self.patches = folder / "patches"
        self.patches.mkdir(parents=True, exist_ok=True)
        self.tokens = {"prompt_tokens": 0, "completion_tokens": 0}
        self.asked = 0

    def read(self, *names):
        return {name: (self.folder / name).read_text() for name in names}

    def ask(self, stage):
        say(f"  {stage}: asking {self.provider['model']}")
        self.asked = time.monotonic()

    def count(self, usage):
        for name in self.tokens:
            self.tokens[name] += usage.get(name) or 0
        say(f"  answered in {time.monotonic() - self.asked:.0f} s with {usage.get('completion_tokens') or 0:,} tokens")

    def patch(self, stage, names, goal, check, *, rounds, images=(), fallback=False):
        """Propose, apply and check, up to `rounds` times.

        `check` returns None to accept or a message for the next round. With fallback=True the
        project may already work, so a failed attempt restores the files it started from.
        """
        from openai import OpenAIError
        from patchling import transform
        from patchling.core import save_files

        before = self.read(*names)
        turn, told = 0, set()

        def verify(files):
            nonlocal turn
            turn += 1
            if files.keys() != before.keys():
                return f"Edit only {', '.join(names)}. Do not add, rename or delete files."
            save_files(files, self.folder)
            say(f"  {stage} round {turn}: checking")
            problem = check()
            say(f"  {stage} round {turn}: " + ("accepted" if problem is None else "sent back: " + shorten(problem)))
            if problem is None:
                return True
            told.add(problem)
            if turn < rounds:
                self.ask(stage)
            return problem

        self.ask(stage)
        try:
            result = transform(
                before, goal, verify=verify, max_rounds=rounds,
                generate={**self.provider, "images": [str(path) for path in images], "on_usage": self.count},
                apply=self.provider)
        except OpenAIError as error:
            save_files(before, self.folder)
            raise Stop(f"The model request failed: {shorten(str(error), 400)}\nFinished steps are saved. Continue "
                       f"with --out {self.folder} --from {stage.split('-')[0]}") from None
        done = len(list(self.patches.glob("*.diff")))
        for number, entry in enumerate(result.log, start=done + 1):
            text = entry.diff.rstrip("\n") + "\n"
            (self.patches / f"{number:02d}-{stage}.diff").write_text(text)
            if entry.error:
                (self.patches / f"{number:02d}-{stage}.txt").write_text(entry.error.rstrip("\n") + "\n")
                if not any(problem in entry.error for problem in told):  # It failed before the check could run.
                    say(f"  {stage}: patch {number} did not apply: {shorten(entry.error)}")
        if not result.verified:
            save_files(before, self.folder)
            if not fallback:
                raise Stop(f"No accepted {stage} patch after {rounds} rounds. See {self.patches}")
            say(f"  {stage}: kept the version that already works")
        return result.verified


def shorten(text, limit=220):
    line = " ".join(text.split())
    return line if len(line) <= limit else line[:limit] + "..."


# --- training, in its own process --------------------------------------------

def trainer(folder, command, *options, quiet=False):
    """Run trainer.py. Returns its result, which holds "rejected" if a patch can fix the problem."""
    secret = re.compile(r"KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL", re.I)
    clean = {name: value for name, value in os.environ.items() if not secret.search(name)}
    clean["PYTHONWARNINGS"] = "ignore"
    report = folder / f"{command}.json"
    report.unlink(missing_ok=True)
    run = subprocess.Popen([sys.executable, "-u", str(HERE / "trainer.py"), command, str(folder), *map(str, options)],
                           env=clean, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    tail = []
    for line in run.stdout:
        tail = (tail + [line])[-40:]
        if not quiet and line.startswith("  step"):
            print(line, end="", flush=True)
    if run.wait() not in (0, 3) or not report.exists():
        raise Stop("trainer.py failed:\n" + "".join(tail))
    return json.loads(report.read_text())


def make_data(studio, options):
    last = {}

    def check():
        last.update(trainer(studio.folder, "data", *options.device, "--samples", options.samples))
        return last.pop("rejected", None)

    if problem := check():
        raise Stop(f"{options.data or 'The starter data.py'} does not pass: {problem}")
    if not studio.offline and not options.data:
        write_data(studio, last, check)
    say(f"  {last['origin']}" + (f"\n  {last['credits']}" if last["credits"] else ""))
    if all(last["wrap"][1:]):
        shutil.copy(HERE / "starter" / "generator-wrap.hndl", studio.folder / "generator.hndl")
    else:  # Three doublings lead to the full size, so start at an eighth of it.
        path, (_, height, width) = studio.folder / "generator.hndl", last["shape"]
        path.write_text(path.read_text().replace("reshape(256, 4, 4)", f"reshape(256, {height // 8}, {width // 8})"))


def make_bank(studio, options):
    """Simulate the whole training set once. A finished one is used again."""
    say(f"  making {options.samples:,} samples to train on and {options.samples // 2:,} to score with")
    result = trainer(studio.folder, "bank", "--samples", options.samples, *options.device)
    if "rejected" in result:
        raise Stop(f"{result['rejected']}\nRepeat the data step with --out {studio.folder} --from data")
    say(f"  ready, {result['seconds']:.0f} s of simulation")


def write_data(studio, last, check):
    sheet = studio.folder / "sheet.png"
    studio.patch("data", ["data.py"], DATA_GOAL.format(direction=studio.direction), check, rounds=4, images=[sheet])
    columns = "Each row is one clip, frames left to right." if last["axis"] == "frames" else "It shows many samples."
    numbers = json.dumps({name: last[name] for name in ("shape", "std", "measures", "origin")})
    studio.patch("data-review", ["data.py"], DATA_REVIEW.format(
        direction=studio.direction, columns=columns, numbers=numbers), check, rounds=2, images=[sheet], fallback=True)
    # The review may have been rejected, so describe the files that were kept.
    if problem := check():
        raise Stop(f"data.py no longer passes: {problem}")


def describe(result):
    if "rejected" in result:
        return f"They do not work yet:\n{result['rejected']}"
    parts = ", ".join(f"{name} {value:.2f}" for name, value in sorted(result["parts"].items(), key=lambda p: -p[1]))
    return (f"After {result['steps']} steps they scored {result['score']:.3f}. Lower is better. Two batches of real "
            f"data score {result['floor']:.3f}, and always drawing the average sample scores about 0.8. "
            f"By feature: {parts}. The generator has {result['generator_parameters']:,} parameters.")


def try_smooth(studio, options, current):
    """Hard edges train best with plain upsampling, smooth waves with bilinear. Try both and keep the better."""
    path = studio.folder / "generator.hndl"
    plain = path.read_text()
    if plain != (HERE / "starter" / "generator-wrap.hndl").read_text() or "score" not in current:
        return current
    shutil.copy(HERE / "starter" / "generator-wrap-smooth.hndl", path)
    trial = trainer(studio.folder, "train", "--steps", options.trial_steps, *options.device, quiet=True)
    better = trial.get("score", float("inf")) <= MARGIN * current["score"]
    say(f"  plain upsampling scored {current['score']:.3f}, bilinear {trial.get('score', float('nan')):.3f}. "
        f"Starting from {'bilinear' if better else 'plain'}.")
    if better:
        return trial
    path.write_text(plain)
    return current


def design_networks(studio, options, evidence=None):
    """Keep a proposal only if a short training run scores better than the current networks."""
    names = ["generator.hndl", "critic.hndl", "training.json"]
    data = json.loads((studio.folder / "data.json").read_text())
    say(f"  networks: trial run of the current pair, {options.trial_steps} steps")
    current = trainer(studio.folder, "train", "--steps", options.trial_steps, *options.device, quiet=True)
    if not evidence:
        current = try_smooth(studio, options, current)
    say("  " + shorten(describe(current)))
    if studio.offline:
        if "rejected" in current:
            raise Stop(current["rejected"])
        return

    def check():
        trial = trainer(studio.folder, "train", "--steps", options.trial_steps, *options.device, quiet=True)
        if "rejected" in trial:
            return trial["rejected"]
        if "score" in current and trial["score"] > MARGIN * current["score"]:
            return (f"Not clearly better than the pair you started from, which scored {current['score']:.3f} in the "
                    f"same {options.trial_steps} steps. A gain under 10% could be chance. {describe(trial)}\n"
                    "Try a different change.")
        say(f"  trial score {trial['score']:.3f}" + (f", was {current['score']:.3f}" if "score" in current else ""))
        return None

    baseline = "The current networks: " + describe(current)
    if evidence:
        baseline += f"\nA full training run of the current networks: {describe(evidence)}"
    goal = NETWORK_GOAL.format(shape=", ".join(map(str, data["shape"])), baseline=baseline,
                               data=(studio.folder / "data.py").read_text())
    studio.patch("networks", names, goal, check, rounds=3, images=[studio.folder / "sheet.png"],
                 fallback="score" in current)


def command_line(direction, options):
    """The command that repeats this run, for the page to show."""
    # Double quotes read best. Fall back to shell quoting if the sentence has characters they do not protect.
    quoted = shlex.quote(direction) if re.search(r'["$`\\!]', direction) else f'"{direction}"'
    line = f"python train-particlegan.py {quoted}"
    if options.data:
        line += f" --data {shlex.quote(os.path.relpath(options.data, HERE))}"
    if options.offline:
        line += " --offline"
    if options.samples != SAMPLES:
        line += f" --samples {options.samples}"
    if options.steps != STEPS:
        line += f" --steps {options.steps}"
    if options.model != MODEL and not options.offline:
        line += f" --model {shlex.quote(options.model)}"
    return line


def train(studio, options):
    say(f"  {options.steps} steps")
    result = trainer(studio.folder, "train", "--steps", options.steps, "--export", *options.device)
    if "rejected" in result:
        raise Stop(result["rejected"])
    if result["score"] > GOOD_SCORE and not studio.offline:
        say(f"  score {result['score']:.3f} is above {GOOD_SCORE}. Asking for better networks.")
        names = ["generator.hndl", "critic.hndl", "training.json", "model.onnx", "particles.bin", "gan.json",
                 "train.json", "sheet.png", "nearest.png"]
        first = {name: (studio.folder / name).read_bytes() for name in names}
        design_networks(studio, options, evidence=result)
        if any((studio.folder / name).read_bytes() != first[name] for name in names[:3]):
            second = trainer(studio.folder, "train", "--steps", options.steps, "--export", *options.device)
        else:
            second = {}
        if second.get("score", 9) >= result["score"]:
            for name, content in first.items():
                (studio.folder / name).write_bytes(content)
        else:
            result = second
    page = json.loads((studio.folder / "gan.json").read_text())
    page["command"] = command_line(studio.direction, options)
    (studio.folder / "gan.json").write_text(json.dumps(page))
    say(f"  score {result['score']:.3f}, where 0 is perfect and real data scores {result['floor']:.3f}")
    say(versus_data(result))


def versus_data(result):
    """What the network adds to the samples it learned from, which could be shipped instead."""
    return (f"  The training samples themselves score {result['bank']:.3f}.\n"
            f"  Halfway between two: the network scores {result['blend']:.3f}, "
            f"averaging two samples scores {result['crossfade']:.3f}.\n"
            f"  {result['copies']:.1%} of its samples are closer to a training sample than fresh ones are. 1% is normal. "
            "See nearest.png.")


# --- the page ----------------------------------------------------------------

class Quiet(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript",
                      ".hndl": "text/plain; charset=utf-8", ".py": "text/plain; charset=utf-8",
                      ".diff": "text/plain; charset=utf-8"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


@contextlib.contextmanager
def serving(folder, port=0):
    server = ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Quiet, directory=str(folder)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{server.server_port}/"
    finally:
        server.shutdown()
        server.server_close()


@contextlib.contextmanager
def browser():
    from playwright.sync_api import Error, sync_playwright

    # Software WebGL, so the check behaves the same with and without a GPU.
    flags = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
    with sync_playwright() as play:
        try:
            chrome = play.chromium.launch(executable_path=os.environ.get("CHROME_BIN") or None, args=flags)
        except Error as error:
            raise Stop("The demo check needs Chromium. Run `python -m playwright install chromium`, or set "
                       f"CHROME_BIN to a Chromium executable.\n{shorten(str(error))}") from None
        try:
            yield chrome
        finally:
            chrome.close()


def try_page(folder):
    """Open the demo at two sizes and use every control. Returns (problem or None, facts)."""
    from playwright.sync_api import Error

    facts = {}
    with serving(folder) as address, browser() as chrome:
        for name, width, height in (("desktop", 1280, 800), ("mobile", 390, 844)):
            page = chrome.new_page(viewport={"width": width, "height": height}, accept_downloads=True)
            problems = []
            page.on("pageerror", lambda error, problems=problems: problems.append(f"Uncaught {error}"))
            page.on("console", lambda message, problems=problems:
                    problems.append(f"console.error: {message.text}") if message.type == "error" else None)
            page.on("dialog", lambda dialog, problems=problems:
                    (problems.append("The page opened a dialog box."), dialog.dismiss()))
            try:
                problem = use_page(page, address, folder, name, width, facts)
            except Error as error:
                problem = f"The page stopped responding: {shorten(str(error), 400)}"
            page.close()
            if problems or problem:
                found = list(dict.fromkeys(filter(None, [problem, *problems])))
                return f"At {width}x{height}: " + "\n".join(found[:6]), facts
    return None, facts


def why_blocked(log):
    """Pick the useful line out of a Playwright click log."""
    if found := re.search(r"<[^\n]*> (?:from <[^\n]*> subtree )?intercepts pointer events", log):
        return f"{found[0]}. Something covers it."
    for sign, meaning in (("outside of the viewport", "it lies outside the screen and cannot be scrolled to."),
                          ("not stable", "it keeps moving."),
                          ("not enabled", "it is disabled.")):
        if sign in log:
            return meaning
    return "the page was too busy to respond for 15 seconds. Draw less per frame."


def use_page(page, address, folder, name, width, facts):
    from playwright.sync_api import Error

    page.goto(address)
    # Polling from here keeps the page's content security policy on, as visitors will have it.
    deadline = time.monotonic() + 90
    while not page.evaluate("Boolean(window.particlegan?.ready || window.particlegan?.failure)"):
        if time.monotonic() > deadline:
            return "demo() did not finish within 90 seconds."
        page.wait_for_timeout(200)
    if failure := page.evaluate("particlegan.failure"):
        return failure
    page.wait_for_timeout(2500)
    main = page.locator("#demo")
    first = main.screenshot()
    page.wait_for_timeout(700)
    second = main.screenshot()
    page.screenshot(path=folder / f"{name}.png")
    if blank(second):
        return "#demo is one flat color. Nothing was drawn."
    if first == second and json.loads((folder / "gan.json").read_text())["axis"] == "frames":
        return "Nothing moves. The channels are frames of a clip, so play them."
    if page.evaluate("document.documentElement.scrollWidth") > width + 1:
        return f"The page scrolls sideways: it is {page.evaluate('document.documentElement.scrollWidth')}px wide."
    if small := page.evaluate("""() => [...document.querySelectorAll('#demo *')]
            .filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && e.checkVisibility()
                && parseFloat(getComputedStyle(e).fontSize) < 13.5)
            .slice(0, 4).map(e => `"${e.textContent.trim().slice(0, 30)}" is ${getComputedStyle(e).fontSize}`)"""):
        return "Text is too small. Use at least 14px: " + ", ".join(small)
    calls = page.evaluate("particlegan.gan.calls")
    if not calls:
        return "The demo never called gan.generate, so the trained network is not used."
    controls = page.locator("#demo :is(button, input, select, [role=button], [role=slider])")
    total = controls.count()
    if not total:
        return "There are no controls. Use button, input or select elements."
    used = 0
    for index in range(total):
        control = controls.nth(index)
        if index >= controls.count() or not control.is_visible() or not control.is_enabled():
            continue
        label = control.evaluate("""e => (e.labels?.[0]?.textContent || e.getAttribute('aria-label')
            || e.textContent || '').trim()""")
        if not label:
            return f"Control {index + 1} has no label: {control.evaluate('e => e.outerHTML')[:200]}"
        kind = control.evaluate("e => e.tagName === 'INPUT' ? e.type : e.tagName.toLowerCase()")
        if kind == "range":
            for end in ("max", "min"):
                control.evaluate("""(e, end) => { e.value = e[end] || (end === 'max' ? 100 : 0);
                    for (const type of ['input', 'change']) e.dispatchEvent(new Event(type, { bubbles: true })); }""", end)
                page.wait_for_timeout(120)
        elif kind == "select":
            control.select_option(index=control.locator("option").count() - 1)
        elif kind in ("button", "checkbox", "radio", "div", "span"):
            try:
                control.click(timeout=15_000)
            except Error as error:
                return f'Could not click "{label}": {why_blocked(str(error))}'
        used += 1
        page.wait_for_timeout(150)
    page.wait_for_timeout(900)
    if failure := page.evaluate("particlegan.failure"):
        return failure
    if page.evaluate("particlegan.gan.calls") <= calls:
        return "No control asked the generator for a new sample. Steer it with gan.find, gan.latent or gan.mix."
    facts[name] = f"{used} controls used, {page.evaluate('particlegan.gan.ms'):.0f} ms per sample"
    return None


def blank(png):
    import io

    from PIL import Image

    return max(high - low for low, high in Image.open(io.BytesIO(png)).convert("RGB").getextrema()) < 12


def make_demo(studio, _options):
    folder = studio.folder
    for name in ("index.html", "host.css", "gan.js"):
        shutil.copy(HERE / "host" / name, folder / name)
    facts = {}

    def check():
        problem, found = try_page(folder)
        if problem and ("too busy" in problem or "stopped responding" in problem):
            # Something else may have been using the computer. Look again before blaming the page.
            problem, found = try_page(folder)
        facts.update(found)
        return problem

    if studio.offline:
        if problem := check():
            raise Stop(problem)
        return
    gan = json.loads((folder / "gan.json").read_text())
    measures = "; ".join(f"{m['name']} from {m['min']:.3g} to {m['max']:.3g}" for m in gan["measures"])
    goal = DEMO_GOAL.format(direction=studio.direction, axis=json.dumps(gan["axis"]), wrap=json.dumps(gan["wrap"]),
                            count=len(gan["measures"][0]["values"]), ms=20, measures=measures,
                            data=(folder / "data.py").read_text())
    names = ["demo.js", "demo.css"]
    studio.patch("demo", names, goal, check, rounds=5, images=[folder / "sheet.png"])
    for _ in range(2):
        review = DEMO_REVIEW.format(direction=studio.direction, facts=goal.split("gan is the trained generator:")[1]
                                    .split("The training set, for reference")[0])
        accepted = studio.patch("demo-review", names, review, check, rounds=2, fallback=True,
                                images=[folder / "desktop.png", folder / "mobile.png"])
        # A rejected review leaves screenshots of the page that was thrown away. Take them again.
        if not accepted and (problem := check()):
            raise Stop(f"The demo no longer passes: {problem}")
    say("  " + ", ".join(f"{name}: {fact}" for name, fact in facts.items()))


# --- command line ------------------------------------------------------------

def parse(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("direction", nargs="?", help="What to train and what it is for, in one sentence.")
    parser.add_argument("--out", type=Path, help="Folder for this run. The default comes from the direction.")
    parser.add_argument("--from", dest="start", choices=STAGES,
                        help="Redo an earlier run in --out from this step on. Its files from that step are replaced.")
    parser.add_argument("--steps", type=int, default=STEPS, help=f"Training steps (default {STEPS}).")
    parser.add_argument("--data", type=Path,
                        help="Use this data.py, such as examples/land.py, instead of asking for one.")
    parser.add_argument("--samples", type=int, default=SAMPLES, help=f"Size of the training set (default {SAMPLES}).")
    parser.add_argument("--trial-steps", type=int, default=300, help="Steps for each trial of new networks (default 300).")
    parser.add_argument("--device", help='Such as "cuda:0" or "cpu". The default is a GPU if there is one.')
    parser.add_argument("--model", default=MODEL, help=f"Model for every patch (default {MODEL}).")
    parser.add_argument("--effort", default="low",
                        help="Reasoning effort. The default, low, relies on the checks to catch mistakes. "
                             'More effort is slower and costs more. Use "" for the model\'s own setting.')
    parser.add_argument("--offline", action="store_true", help="Train and open the starter project. No key, no requests.")
    parser.add_argument("--no-open", action="store_true", help="Build the demo without opening it.")
    parser.add_argument("--port", type=int, default=0, help="Port for the finished demo. The default is any free port.")
    args = parser.parse_args(argv)
    args.device = ["--device", args.device] if args.device else []
    saved = args.out / "direction.txt" if args.out else None
    if not args.direction and saved and saved.exists():
        args.direction = saved.read_text().strip()
    if not args.direction and args.offline:
        args.direction = args.data.stem.capitalize() if args.data else "Ripples in a tray of water."
    if not args.direction or not args.direction.strip():
        parser.error('Give a direction, such as "The way an ocean moves suitable for level design."')
    if args.data and not args.data.is_file():
        parser.error(f"{args.data} does not exist.")
    if min(args.steps, args.trial_steps) < 12:
        parser.error("Use at least 12 steps.")
    if not 512 <= args.samples <= 65536:
        parser.error("Use 512 to 65536 samples.")
    if not args.out:
        slug = "-".join(re.findall(r"[a-z0-9]+", args.direction.lower())[:6]) or "demo"
        args.out = HERE / "runs" / slug
    if not args.start and args.out.exists() and any(args.out.iterdir()):
        parser.error(f"{args.out} already holds a run. Pick another --out, or continue it with --from.")
    args.start = args.start or "data"
    if args.start != "data" and not (args.out / "data.json").exists():
        parser.error(f"{args.out} has no finished data step to continue from.")
    if args.start == "demo" and not (args.out / "model.onnx").exists():
        parser.error(f"{args.out} has no trained model yet. Use --from train.")
    return args


def main():
    args = parse()
    for package in ("patchling", "hndl", "particlegan", "onnxscript", "playwright", "PIL"):
        try:
            __import__(package)
        except ImportError:
            raise Stop(f"{package} is missing. Run: python -m pip install -r {HERE / 'requirements.txt'}") from None
    with browser():
        pass  # Find out now, not after paying for three steps.
    studio = Studio(args.out, args.direction.strip(), args.model, args.effort, args.offline)
    if args.start == "data":
        for path in (HERE / "starter").iterdir():
            if not path.name.startswith("generator-wrap"):  # These two are for tiles that wrap.
                shutil.copy(path, args.out / path.name)
        if args.data:
            shutil.copy(args.data, args.out / "data.py")
        (args.out / "direction.txt").write_text(studio.direction + "\n")
    say(f'"{studio.direction}"\n{args.out}')
    steps = {"data": make_data, "networks": design_networks, "train": train, "demo": make_demo}
    for number, stage in enumerate(STAGES, start=1):
        if STAGES.index(stage) < STAGES.index(args.start):
            continue
        say(f"\n{number}/4 {stage}")
        started = time.monotonic()
        if stage == "networks" or stage == args.start == "train":
            make_bank(studio, args)
        steps[stage](studio, args)
        say(f"  done in {time.monotonic() - started:.0f} s")
    if not args.offline:
        say(f"\nPatchling used {studio.tokens['prompt_tokens']:,} input and "
            f"{studio.tokens['completion_tokens']:,} output tokens to write the patches.")
    if args.no_open:
        say(f"\nReady. Open it with: python -m http.server --bind 127.0.0.1 -d {args.out}")
        return
    with serving(args.out, args.port) as address:
        say(f"\nReady at {address}  Press Ctrl+C to stop.")
        webbrowser.open(address)
        with contextlib.suppress(KeyboardInterrupt):
            while True:
                time.sleep(3600)


if __name__ == "__main__":
    main()
