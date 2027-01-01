"""Check data.py, build the HNDL networks, train ParticleGAN and export the browser files.

    python trainer.py data runs/my-run
    python trainer.py train runs/my-run --steps 2000 --export

train-particlegan.py runs this as a separate process without provider keys, because
data.py was written by a model. The import check below catches mistakes and obvious
misuse. It is not a sandbox. Read data.py before you run one from someone else.
"""
import argparse
import ast
import json
import math
from pathlib import Path
import sys
import time

import numpy as np
from PIL import Image, ImageDraw
import torch

MAX_GENERATOR = 1_500_000  # Parameters. Four bytes each travel to the browser.
MAX_CRITIC = 4_000_000
LIMITS = {"z_dim": (16, 128), "num_particles": (256, 4096), "batch_size": (32, 256)}


class Rejected(Exception):
    """A problem the next patch can fix. The message goes back to the model."""


# --- data.py -----------------------------------------------------------------

def guard(source):
    """Allow math and torch, and refuse the usual ways out of them."""
    banned_names = {"open", "exec", "eval", "compile", "input", "globals", "locals", "vars",
                    "getattr", "setattr", "delattr", "breakpoint"}
    banned_torch = {"load", "save", "hub", "jit", "package", "distributed", "multiprocessing",
                    "utils", "ops", "classes", "serialization", "from_file", "compile", "export"}
    for node in ast.walk(ast.parse(source)):
        names = []
        if isinstance(node, ast.Import):
            names = [alias.name for alias in node.names]
        elif isinstance(node, ast.ImportFrom):
            names = [node.module or "."]
        for name in names:
            if name not in ("math", "torch", "torch.nn.functional"):
                raise Rejected(f"data.py line {node.lineno}: import only math and torch, not {name}.")
        if isinstance(node, ast.Name) and (node.id in banned_names or node.id.startswith("__")):
            raise Rejected(f"data.py line {node.lineno}: {node.id} is not allowed.")
        if isinstance(node, ast.Attribute) and (node.attr in banned_torch or node.attr.startswith("__")):
            raise Rejected(f"data.py line {node.lineno}: .{node.attr} is not allowed.")


class Data:
    """The checked contents of data.py."""

    def __init__(self, folder):
        source = (folder / "data.py").read_text()
        scope = {"__name__": "data"}
        try:
            guard(source)
            exec(compile(source, "data.py", "exec"), scope)  # noqa: S102 - see the module docstring
        except SyntaxError as error:
            raise Rejected(f"data.py line {error.lineno}: {error.msg}") from None
        try:
            self.title, self.summary = str(scope["TITLE"]), str(scope["SUMMARY"])
            self.shape, self.axis, self.wrap = tuple(scope["SHAPE"]), scope["AXIS"], tuple(scope["WRAP"])
            self._sample, self._measure = scope["sample"], scope["measure"]
        except KeyError as error:
            raise Rejected(f"data.py must define {error}.") from None
        channels, height, width = self.shape
        if not (1 <= channels <= 32 and {height, width} <= {16, 24, 32, 40, 48, 56, 64}):
            raise Rejected("SHAPE needs 1 to 32 channels, and a height and width divisible by 8 from 16 to 64.")
        if math.prod(self.shape) > 65536:
            raise Rejected("SHAPE holds more than 65,536 values. Use fewer channels or a smaller tile.")
        if self.axis == "rgb" and channels != 3:
            raise Rejected('AXIS "rgb" needs exactly 3 channels.')
        if isinstance(self.axis, (list, tuple)) and len(self.axis) != channels:
            raise Rejected("AXIS must name every channel once.")
        if len(self.wrap) != 3 or not all(type(flag) is bool for flag in self.wrap):
            raise Rejected("WRAP must hold three booleans.")

    def sample(self, n, generator):
        x = self._sample(n, generator, generator.device)
        if not isinstance(x, torch.Tensor) or x.shape != (n, *self.shape) or x.dtype != torch.float32:
            found = f"{tuple(x.shape)} {x.dtype}" if isinstance(x, torch.Tensor) else type(x).__name__
            raise Rejected(f"sample({n}) must return float32 {(n, *self.shape)}, not {found}.")
        return x

    def measure(self, x):
        values = self._measure(x)
        if not isinstance(values, dict) or not 2 <= len(values) <= 5:
            raise Rejected("measure must return a dictionary with 2 to 5 entries.")
        for name, value in values.items():
            if value.shape != (len(x),) or not value.isfinite().all():
                raise Rejected(f"measure {name!r} must be {len(x)} finite numbers, got shape {tuple(value.shape)}.")
        return {name: value.float() for name, value in values.items()}


def stream(device, seed):
    return torch.Generator(device).manual_seed(seed)


def check_data(folder, device):
    data = Data(folder)
    x = data.sample(512, stream(device, 1))
    if not x.isfinite().all():
        raise Rejected("sample returned NaN or infinity.")
    if x.abs().max() > 1.0001:
        raise Rejected(f"Values must stay in [-1, 1]. Found {x.min():.2f} to {x.max():.2f}.")
    if not torch.equal(x, data.sample(512, stream(device, 1))):
        raise Rejected("The same generator seed must give the same samples. Pass generator= to every torch.rand call.")
    if x.std() < 0.15:
        raise Rejected(f"Samples barely use the range: standard deviation {x.std():.3f}. Aim for 0.25 to 0.6.")
    if (x.abs() > 0.999).float().mean() > 0.4:
        raise Rejected("Over 40% of the values are clipped at -1 or 1. Scale the signal down.")
    if x.std(0).mean() < 0.08:
        raise Rejected("The samples are nearly identical. Randomize more of the scene.")
    if data.axis == "frames" and data.shape[0] > 1:
        step = (x[:, 1:] - x[:, :-1]).abs().mean() / x.std()
        if step < 0.01:
            raise Rejected("Consecutive frames are nearly identical. Make it move.")
        if step > 0.9:
            raise Rejected("Consecutive frames are unrelated. Use slower motion or more frames.")
    for axis, wraps in enumerate(data.wrap, start=1):
        if wraps and x.shape[axis] > 1 and not (axis == 1 and data.axis != "frames"):
            # Compare with the sharpest step inside, because a grout line may sit right on the edge.
            others = [d for d in range(4) if d != axis]
            near = x.diff(dim=axis).abs().mean(others).max()
            seam = (x.select(axis, 0) - x.select(axis, -1)).abs().mean()
            if seam > 1.4 * near + 0.01:
                name = ("frame", "row", "column")[axis - 1]
                raise Rejected(f"WRAP says the {name} axis wraps, but the last {name} to the first jumps "
                               f"{seam / near:.1f} times as far as any neighbors do. Use whole periods, and do not "
                               "include both endpoints (use arange(n) / n, not linspace(0, 1, n)).")
    values = data.measure(x)
    for name, value in values.items():
        if value.std() < 1e-6 * (1 + value.abs().mean()):
            raise Rejected(f"measure {name!r} is the same for every sample.")
    names = list(values)
    links = torch.corrcoef(torch.stack(list(values.values()))).abs()
    for i in range(len(names)):
        for j in range(i):
            if links[i, j] > 0.97:
                raise Rejected(f"measures {names[j]!r} and {names[i]!r} say the same thing. Replace one.")
    cost = math.inf  # The fastest of five, so that other work on this computer does not count.
    for seed in range(5):
        started = time.perf_counter()
        data.sample(128, stream(device, seed)).sum().item()
        cost = min(cost, time.perf_counter() - started)
    if cost > 0.4:
        raise Rejected(f"sample(128) takes {cost * 1000:.0f} ms and runs on every training step. Vectorize it.")
    sheet(folder / "sheet.png", data, [("real", x)], rows=8)
    return {"shape": data.shape, "axis": data.axis, "wrap": data.wrap, "std": round(float(x.std()), 3),
            "sample_ms": round(cost * 1000, 1),
            "measures": {k: [round(float(q), 4) for q in v.quantile(torch.tensor([.05, .5, .95], device=v.device))]
                         for k, v in values.items()}}


def sheet(path, data, groups, rows):
    """Draw `rows` rows per group. A clip fills a row with eight frames. Stills share rows."""
    ramp = np.array([[10, 16, 40], [24, 78, 119], [47, 160, 160], [180, 220, 170], [255, 250, 230]], float)
    channels, height, width = data.shape
    scale = max(1, 96 // width)
    shown = [0] if data.axis == "rgb" else np.linspace(0, channels, min(8, channels), endpoint=False).astype(int)
    tile = (height * scale + 4, width * scale + 4)
    abreast = 8 // len(shown)
    canvas = Image.new("RGB", (tile[1] * len(shown) * abreast, (tile[0] * rows + 18) * len(groups)), "white")
    draw, top = ImageDraw.Draw(canvas), 0
    for label, x in groups:
        unit = "tile" if len(shown) == 1 else "row" if abreast == 1 else f"group of {len(shown)} tiles"
        draw.text((4, top + 3), f"{label}: each {unit} is one sample", fill="black")
        top += 18
        pick = torch.linspace(0, len(x) - 1, rows * abreast).long()
        for number, item in enumerate(x[pick.to(x.device)].clamp(-1, 1).cpu().numpy()):
            for column, channel in enumerate(shown):
                if data.axis == "rgb":
                    pixels = (item.transpose(1, 2, 0) + 1) * 127.5
                else:
                    light = (item[channel] + 1) / 2 * (len(ramp) - 1)
                    low = np.minimum(light.astype(int), len(ramp) - 2)
                    pixels = ramp[low] + (ramp[low + 1] - ramp[low]) * (light - low)[..., None]
                image = Image.fromarray(pixels.round().astype(np.uint8)).resize((width * scale, height * scale), 0)
                canvas.paste(image, ((number % abreast * len(shown) + column) * tile[1], top + number // abreast * tile[0]))
        top += rows * tile[0]
    canvas.save(path)


# --- networks ----------------------------------------------------------------

def build(folder, data, settings, device):
    """HNDL infers the seed, projection and channel sizes from the two contracts."""
    from hndl import HNDLError
    from hndl.torch import network
    from particlegan import init

    contracts = {"generator": (("B", settings["z_dim"]), ("B", *data.shape), MAX_GENERATOR),
                 "critic": (("B", *data.shape), ("B", 1), MAX_CRITIC)}
    models = []
    for seed, (name, (inputs, outputs, limit)) in enumerate(contracts.items()):
        try:
            model = network((folder / f"{name}.hndl").read_text(), input_shape=inputs, output_shape=outputs,
                            device=str(device))
        except HNDLError as error:
            raise Rejected(f"HNDL rejected {name}.hndl for {inputs} -> {outputs}:\n{error}") from None
        size = sum(p.numel() for p in model.parameters())
        if size > limit:
            raise Rejected(f"{name}.hndl has {size:,} parameters. The limit is {limit:,}.")
        models.append(init.deterministic_orthogonal_(model, seed=seed))
    return models


def read_settings(folder):
    try:
        settings = json.loads((folder / "training.json").read_text())
    except ValueError as error:
        raise Rejected(f"training.json is not valid JSON: {error}") from None
    if settings.keys() != LIMITS.keys():
        raise Rejected(f"training.json must hold exactly {', '.join(LIMITS)}.")
    for name, (low, high) in LIMITS.items():
        if type(settings[name]) is not int or not low <= settings[name] <= high:
            raise Rejected(f"training.json: {name} must be an integer from {low} to {high}.")
    return settings


# --- scoring -----------------------------------------------------------------

class Score:
    """How far generated samples are from fresh real ones. 0 is a perfect match.

    Each feature contributes the Wasserstein-1 distance between its two distributions,
    in units of the real standard deviation. Bands that are nearly empty in the real
    data use 5% of the average band instead. A generator that always returns the average
    sample scores about 0.8. `floor` is what two real batches score.
    """

    def __init__(self, data, device, n):
        self.data = data
        rays = torch.randn(math.prod(data.shape), 128, generator=stream(device, 11), device=device)
        self.rays = rays / rays.norm(dim=0)
        fy = torch.fft.fftfreq(data.shape[1], device=device)[:, None]
        fx = torch.fft.rfftfreq(data.shape[2], device=device)[None]
        self.band = ((fy ** 2 + fx ** 2).sqrt() / 0.5 * 6).long().clamp(max=5).flatten()
        self.real = self.features(data.sample(n, stream(device, 12)))
        self.floor = self.compare(data.sample(n, stream(device, 13)))[0]

    def features(self, x):
        power = torch.fft.rfft2(x, norm="ortho").abs().square().mean(1).flatten(1)
        bands = torch.zeros(len(x), 6, device=x.device).index_add_(1, self.band, power)
        groups = {name: value[:, None] for name, value in self.data.measure(x).items()}
        groups["pixels"] = x.flatten(1) @ self.rays
        groups["texture"] = bands.sqrt()
        seams = [(x.select(axis, 0) - x.select(axis, -1)).abs().flatten(1).mean(1)
                 for axis in (1, 2, 3) if self.data.wrap[axis - 1] and (axis > 1 or self.data.axis == "frames")]
        if seams:
            groups["seams"] = torch.stack(seams, 1)
        if self.data.axis == "frames" and x.shape[1] > 2:
            tempo = torch.fft.rfft(x, dim=1, norm="ortho").abs().square().mean((2, 3))
            groups["tempo"] = tempo[:, :6].sqrt()
        return {name: value.sort(0).values for name, value in groups.items()}

    def compare(self, x):
        parts = {}
        for name, fake in self.features(x).items():
            real = self.real[name]
            unit = real.std(0).clamp_min(0.05 * float(real.abs().mean())) if name in ("texture", "tempo") else real.std(0)
            parts[name] = float(((fake - real).abs().mean(0) / unit.clamp_min(1e-6)).mean().clamp(max=9))
        return sum(parts.values()) / len(parts), parts


# --- training ----------------------------------------------------------------

def train(folder, device, steps, export):
    from particlegan import GANTrainer, get_recipe, init

    data, settings = Data(folder), read_settings(folder)
    generator, critic = build(folder, data, settings, device)
    # HNDL checks every layer against its float32 plan, so train in float32 too.
    recipe = get_recipe("unified_v21", **settings, total_steps=steps, prior_kind="mog", standardize=False,
                        sigma_rel=0.0, ema_decay=0.99, training_precision="float32")
    prior = init.deterministic_orthogonal_(recipe.make_prior(sigma=0.1).to(device))
    trainer = GANTrainer(recipe, generator, critic, prior=prior, seed=0)
    batches = stream(device, 0)
    score = Score(data, device, min(1024, settings["num_particles"]))

    @torch.no_grad()
    def serve(model, table):
        """What the page shows: the generator applied to the particles themselves."""
        model.eval()
        codes = centers(table)
        out = torch.cat([model(part) for part in codes.split(256)])
        model.train()
        return codes, out

    best = None
    started = time.perf_counter()
    checks = {round(steps * k / 12) for k in range(1, 13)}
    for step in range(1, steps + 1):
        stats = trainer.step(data.sample(settings["batch_size"], batches))
        if step not in checks:
            continue
        if not all(math.isfinite(float(stats[key])) for key in ("loss_d", "loss_g")):
            raise Rejected(f"Training diverged at step {step}: the loss is not finite.")
        for kind, model, table in (("live", trainer.G, trainer.prior), ("average", trainer.ema_G, trainer.ema_prior)):
            codes, fake = serve(model, table)
            if not fake.isfinite().all():
                continue
            pick = torch.randperm(len(fake), generator=stream("cpu", 3))[:1024].to(device)
            total, parts = score.compare(fake[pick])
            if best is None or total < best["score"]:
                state = {name: value.detach().clone() for name, value in model.state_dict().items()}
                best = {"score": total, "parts": parts, "step": step, "kind": kind, "state": state,
                        "codes": codes.clone(), "fake": fake}
        if best is None:
            raise Rejected(f"The generator returned NaN or infinity by step {step}.")
        print(f"  step {step}/{steps}  score {total:.3f}  best {best['score']:.3f}  "
              f"({time.perf_counter() - started:.0f} s)", flush=True)

    real = data.sample(32, stream(device, 14))
    sheet(folder / "sheet.png", data, [("real", real), ("generated", best["fake"])], rows=4)
    result = {"score": round(best["score"], 4), "floor": round(score.floor, 4),
              "parts": {k: round(v, 3) for k, v in best["parts"].items()}, "best_step": best["step"],
              "weights": best["kind"], "steps": steps, "seconds": round(time.perf_counter() - started, 1),
              "generator_parameters": sum(p.numel() for p in generator.parameters()),
              "critic_parameters": sum(p.numel() for p in critic.parameters())}
    if export:
        trainer.G.load_state_dict(best["state"])
        write_page_files(folder, data, settings, trainer.G, best, result)
    return result


def centers(prior):
    """The learned particles, without the mixture noise added around them in training."""
    [table] = [p for p in prior.parameters() if p.ndim == 2]
    return table.detach()


def remove_notes(path):
    """Drop PyTorch's debugging notes. They name folders on this computer, and people publish this file."""
    import onnx

    model = onnx.load(path)
    graph = model.graph
    for part in [model, graph, *graph.node, *graph.initializer, *graph.input, *graph.output, *graph.value_info]:
        del part.metadata_props[:]
    onnx.save(model, path)


def write_page_files(folder, data, settings, generator, best, result):
    from hndl.deployment import export_onnx

    generator = generator.cpu().eval()
    codes = best["codes"].cpu().float().contiguous()
    with torch.no_grad():
        samples = torch.cat([generator(part) for part in codes.split(256)])
    export_onnx(generator, (codes[:2],), folder / "model.onnx", dynamic_batch=True, verify=True, verbose=False)
    remove_notes(folder / "model.onnx")
    codes.numpy().astype("<f4").tofile(folder / "particles.bin")
    measures = []
    for name, value in data.measure(samples).items():
        rank = value.argsort().argsort().float() / max(1, len(value) - 1)
        measures.append({"name": name, "min": float(value.min()), "max": float(value.max()),
                         "values": [float(f"{v:.5g}") for v in value.tolist()],
                         "percentiles": [round(r, 4) for r in rank.tolist()]})
    first = samples[0].flatten()
    probes = torch.linspace(0, len(first) - 1, 64).long().tolist()
    page = {"title": data.title, "summary": data.summary, "direction": (folder / "direction.txt").read_text().strip(),
            "shape": data.shape, "axis": data.axis, "wrap": data.wrap, "z_dim": settings["z_dim"],
            "measures": measures, "check": [[i, float(first[i])] for i in probes],
            "facts": {"Particles": f"{len(codes):,} learned codes of {settings['z_dim']} numbers",
                      "Generator": f"{result['generator_parameters']:,} parameters",
                      "Critic": f"{result['critic_parameters']:,} parameters, used only in training",
                      "Training": (f"{result['steps']:,} steps in {result['seconds']:.0f} s, "
                                   f"kept step {result['best_step']:,}"),
                      "Score": f"{result['score']:.2f} (0 is perfect, two real batches score {result['floor']:.2f})"}}
    (folder / "gan.json").write_text(json.dumps(page))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["data", "train"])
    parser.add_argument("folder", type=Path)
    parser.add_argument("--steps", type=int, default=2000)
    parser.add_argument("--device", default="cuda" if torch.cuda.is_available() else "cpu")
    parser.add_argument("--export", action="store_true", help="Write the files the browser needs.")
    args = parser.parse_args()
    device = torch.device(args.device)
    try:
        if args.command == "data":
            result = check_data(args.folder, device)
        else:
            result = train(args.folder, device, args.steps, args.export)
    except Rejected as problem:
        result = {"rejected": str(problem)}
    except Exception as error:  # A bug in generated code should reach the model with its line number.
        import traceback
        trace = traceback.extract_tb(error.__traceback__)
        where = next((f" at data.py line {frame.lineno}" for frame in reversed(trace)
                      if frame.filename == "data.py"), None)
        if where is None and "node" not in str(error):
            raise
        result = {"rejected": f"{type(error).__name__}{where or ''}: {error}"}
    (args.folder / f"{args.command}.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result), flush=True)
    sys.exit(3 if "rejected" in result else 0)


if __name__ == "__main__":
    main()
