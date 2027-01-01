"""Check the ParticleGAN example without a key, a GPU or a browser."""
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

EXAMPLE = Path(__file__).resolve().parents[1] / "particlegan"
sys.path.insert(0, str(EXAMPLE))  # trainer.py imports sources.py from its own folder.


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), EXAMPLE / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def missing(*packages):
    return [name for name in packages if importlib.util.find_spec(name) is None]


cli = load("train-particlegan")


class CommandTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))

    def test_direction_names_the_run(self):
        with patch.object(cli, "HERE", self.folder):
            args = cli.parse(["The way an ocean moves suitable for level design."])
        self.assertEqual(args.out, self.folder / "runs" / "the-way-an-ocean-moves-suitable")
        self.assertEqual((args.start, args.model), ("data", "google/gemini-4-helium"))

    def test_refuses_to_overwrite_a_run_or_skip_a_missing_step(self):
        (self.folder / "data.py").write_text("")
        for extra in ([], ["--from", "networks"]):
            with self.subTest(extra), contextlib.redirect_stderr(io.StringIO()) as output:
                with self.assertRaises(SystemExit):
                    cli.parse(["Rain", "--out", str(self.folder), *extra])
                self.assertIn(str(self.folder), output.getvalue())

    def test_continuing_reads_the_saved_direction(self):
        (self.folder / "data.json").write_text("{}")
        (self.folder / "direction.txt").write_text("Rain on glass\n")
        self.assertEqual(cli.parse(["--out", str(self.folder), "--from", "train"]).direction, "Rain on glass")

    def test_smooth_start_must_be_clearly_better(self):
        path = self.folder / "generator.hndl"
        plain, smooth = ((EXAMPLE / "starter" / f"generator-wrap{kind}.hndl").read_text() for kind in ("", "-smooth"))
        options = SimpleNamespace(trial_steps=300, device=[])
        studio = SimpleNamespace(folder=self.folder)
        output = io.StringIO()
        for result, kept, score in (({"score": 0.8}, smooth, 0.8), ({"score": 0.95}, plain, 1.0),
                                    ({"rejected": "It broke."}, plain, 1.0)):
            path.write_text(plain)
            with self.subTest(result), patch.object(cli, "trainer", return_value=result), \
                    contextlib.redirect_stdout(output):
                self.assertEqual(cli.try_smooth(studio, options, {"score": 1.0})["score"], score)
                self.assertEqual(path.read_text(), kept)

    def test_a_busy_computer_gets_a_second_look(self):
        for name in ("too busy to respond", "The page stopped responding"):
            answers = [(name, {}), (None, {"desktop": "fine"})]
            with self.subTest(name), patch.object(cli, "try_page", side_effect=answers) as page:
                cli.make_demo(SimpleNamespace(folder=self.folder, offline=True), None)
                self.assertEqual(page.call_count, 2)
        with patch.object(cli, "try_page", return_value=("Nothing moves.", {})) as page, self.assertRaises(cli.Stop):
            cli.make_demo(SimpleNamespace(folder=self.folder, offline=True), None)
        self.assertEqual(page.call_count, 1)

    def test_page_shows_the_command_that_made_it(self):
        def shown(*argv):
            options = cli.parse([*argv, "--out", str(self.folder / "run")])
            return cli.command_line(options.direction, options)
        self.assertEqual(shown("Slow rain."), 'python train-particlegan.py "Slow rain."')
        self.assertEqual(shown("Slow rain.", "--steps", "5000", "--no-open"),
                         'python train-particlegan.py "Slow rain." --steps 5000')
        self.assertEqual(shown("Rain", "--offline"), 'python train-particlegan.py "Rain" --offline')
        self.assertEqual(shown("Rain", "--offline", "--data", str(EXAMPLE / "examples" / "land.py")),
                         'python train-particlegan.py "Rain" --data examples/land.py --offline')
        for tricky in ('Say "hi"', "Costs $5", "a `b` c", "back\\slash", "It's $5!"):
            self.assertEqual(shlex.split(shown(tricky)), ["python", "train-particlegan.py", tricky])

    def test_blocked_clicks_say_what_to_fix(self):
        covered = 'waiting\n  - <div class="hint">Drag</div> intercepts pointer events\n  - retrying'
        self.assertIn('<div class="hint">Drag</div> intercepts', cli.why_blocked(covered))
        self.assertIn("outside the screen", cli.why_blocked("element is outside of the viewport"))
        self.assertIn("too busy", cli.why_blocked("Timeout 15000ms exceeded."))

    def test_training_never_sees_provider_keys(self):
        fake = self.folder / "trainer.py"
        fake.write_text("import json, os, pathlib, sys\n"
                        "pathlib.Path(sys.argv[2], 'data.json').write_text(json.dumps(dict(os.environ)))\n")
        keys = {"PATCHLING_LLM_API_KEY": "s1", "NANOGPT_API_KEY": "s2", "HF_TOKEN": "s3", "HARMLESS": "yes"}
        with patch.object(cli, "HERE", self.folder), patch.dict(os.environ, keys):
            seen = cli.trainer(self.folder, "data")
        self.assertEqual(seen["HARMLESS"], "yes")
        self.assertFalse({"s1", "s2", "s3"} & set(seen.values()))


class LiveDemoTests(unittest.TestCase):
    def test_published_demos_are_complete_and_keep_local_paths_out(self):
        folders = sorted((EXAMPLE / "demos").iterdir())
        self.assertEqual([folder.name for folder in folders], ["campfire", "moss", "ocean"])
        for folder in folders:
            with self.subTest(folder.name):
                for file in (EXAMPLE / "host").iterdir():
                    self.assertEqual((folder / file.name).read_bytes(), file.read_bytes(), file.name)
                page = json.loads((folder / "gan.json").read_text())
                self.assertEqual(shlex.split(page["command"]), ["python", "train-particlegan.py", page["direction"]])
                for file in folder.iterdir():
                    self.assertNotRegex(file.read_bytes(), rb"site-packages|/home/|/tmp/", file.name)


@unittest.skipIf(missing("numpy", "PIL"), "needs numpy and pillow")
class SourceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sources = load("sources")

    def test_records_are_read_without_running_the_file(self):
        read = self.sources.read_records
        self.assertEqual(read('RECORDS = {"Kauai": ("terrain", 22, -159.5, 60)}\nboom()'),
                         {"Kauai": ("terrain", 22, -159.5, 60)})
        self.assertEqual(read("STEPS = 5"), {})
        for text, message in (("RECORDS = {'a': place()}", "plain values"),
                              ("RECORDS = {'a': ('https://example.com/a.png',)}", "must look like"),
                              ("RECORDS = {'a': ('terrain', '../../x', 0, 9)}", "must look like"),
                              ("RECORDS = {'a': ('terrain', 1e999, 0, 9)}", "must look like"),
                              ("RECORDS = ['terrain']", "must be a dictionary")):
            with self.subTest(text), self.assertRaisesRegex(self.sources.Unavailable, message):
                read(text)

    def test_terrain_joins_tiles_and_names_the_surveys(self):
        import numpy as np
        asked = []

        def tile(z, x, y):  # A plane that rises to the east, so a seam between tiles would show.
            asked.append((z, x, y))
            return np.tile(np.arange(256, dtype=np.float32) + 256 * x, (256, 1)), "srtm/a.tif, other/b.tif"

        with patch.object(self.sources, "terrain_tile", tile):
            arrays, credits = self.sources.load({"Here": ("terrain", 10.0, 20.0, 100)})
        steps = np.diff(arrays["Here"], axis=1)
        self.assertEqual(arrays["Here"].shape, (128, 128))
        self.assertTrue(np.allclose(steps, steps.mean(), atol=0.02) and 1 < steps.mean() <= 4.01, steps.mean())
        self.assertLessEqual(len(asked), 9)
        self.assertIn("SRTM courtesy", credits)
        self.assertIn("another credit", credits)

    def test_overlapping_places_stay_on_one_side(self):
        records = {f"p{i}": ("terrain", 0, 10.0 * i, 50) for i in range(20)}
        records |= {"near p4": ("terrain", 0.1, 40.2, 50), "nearer p4": ("terrain", 0.2, 40.5, 50)}
        train, held = self.sources.split(records)
        self.assertEqual(sorted(train + held), sorted(records))
        self.assertEqual(len(held), len(records) // 5)
        self.assertIn({"p4", "near p4", "nearer p4"} & set(held), ({"p4", "near p4", "nearer p4"}, set()))

    def test_written_examples_list_usable_places(self):
        records = self.sources.read_records((EXAMPLE / "examples" / "land.py").read_text())
        train, held = self.sources.split(records)
        self.assertGreater(len(train), 100)
        self.assertGreater(len(held), 20)


@unittest.skipIf(missing("patchling"), "needs patchling")
class PatchTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        (self.folder / "data.py").write_text("SPEED = 1\n")
        self.enterContext(contextlib.redirect_stdout(io.StringIO()))
        self.enterContext(patch.dict(os.environ, {"PATCHLING_LLM_API_KEY": "test-key"}))
        self.studio = cli.Studio(self.folder, "Rain", "test-model", "low", offline=False)

    def reply(self, *values, path="data.py"):
        """Answer each request with a patch that sets SPEED to the next value."""
        self.requests, before = [], 1
        replies = []
        for value in values:
            old = f"--- a/{path}\n+++ b/{path}\n@@ -1 +1 @@\n-SPEED = {before}\n"
            replies.append(f"```diff\n{old}+SPEED = {value}\n```")
            before = value

        def answer(**request):
            self.requests.append(request)
            return {"choices": [{"message": {"content": replies[len(self.requests) - 1]}}],
                    "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15}}

        self.studio.provider["call_llm"] = answer
        return patch("patchling.transforms.smartapply", side_effect=self.apply)

    def apply(self, diff, files, **options):
        from patchling import smartapply
        self.assertEqual(options.pop("model"), "test-model")
        return smartapply(diff, files)

    def check(self):
        text = (self.folder / "data.py").read_text()
        return None if text == "SPEED = 3\n" else "SPEED must be 3."

    def test_a_failed_check_becomes_the_next_request(self):
        with self.reply(2, 3):
            self.assertTrue(self.studio.patch("data", ["data.py"], "Go faster.", self.check, rounds=3))
        self.assertEqual(len(self.requests), 2)
        self.assertIn("SPEED must be 3.", str(self.requests[1]["messages"]))
        self.assertEqual((self.folder / "data.py").read_text(), "SPEED = 3\n")
        saved = sorted(path.name for path in self.studio.patches.iterdir())
        self.assertEqual(saved, ["01-data.diff", "01-data.txt", "02-data.diff"])
        self.assertEqual(self.studio.tokens, {"prompt_tokens": 20, "completion_tokens": 10})

    def test_a_failed_review_restores_the_working_files(self):
        with self.reply(2, 4):
            self.assertFalse(self.studio.patch("data", ["data.py"], "Go.", self.check, rounds=2, fallback=True))
        self.assertEqual((self.folder / "data.py").read_text(), "SPEED = 1\n")

    def test_without_a_working_version_the_run_stops(self):
        with self.reply(2), self.assertRaisesRegex(SystemExit, "No accepted data patch after 1 rounds"):
            self.studio.patch("data", ["data.py"], "Go.", self.check, rounds=1)

    def test_nanogpt_key_is_used_only_for_nanogpt(self):
        keys = {"GPTDIFF_LLM_API_KEY": "old", "NANOGPT_API_KEY": "nano"}
        del os.environ["PATCHLING_LLM_API_KEY"]
        for base, expected in (("https://nano-gpt.com/api/v1", "nano"), ("https://nano-gpt.com.example.net/v1", "old")):
            with self.subTest(base), patch.dict(os.environ, {**keys, "PATCHLING_LLM_BASE_URL": base}):
                self.assertEqual(cli.provider("m")["api_key"], expected)


FORMULA = """
import math, torch
TITLE, SUMMARY, SHAPE, AXIS, WRAP = "Waves", "Waves.", (8, 32, 32), "frames", (True, True, True)
RECORDS, STEPS = {}, 40
def start(n, records, generator, device):
    return {"size": torch.rand(n, 3, 1, 1, generator=generator, device=device), "time": torch.zeros(n, 1, device=device),
            "clip": torch.zeros(n, *SHAPE, device=device)}
def step(state, i, generator):
    across = torch.arange(32, device=state["size"].device).view(1, 1, 1, -1) / 32
    down = torch.arange(32, device=state["size"].device).view(1, 1, -1, 1) / 32
    turns = torch.arange(1, 4, device=across.device).view(1, -1, 1, 1)
    frame = i % 8
    wave = state["size"] * torch.sin(2 * math.pi * turns * (across + down + frame / 8))
    state["clip"][:, frame] = wave.sum(1) / 3
    state["time"] = state["time"] + 1
    return state
def finish(state):
    return state["clip"]
def measure(x):
    return {"a": x.abs().mean((1, 2, 3)), "b": x[:, 0].amax((1, 2))}
"""


@unittest.skipIf(missing("torch", "numpy", "PIL"), "needs torch, numpy and pillow")
class DataTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.trainer = load("trainer")
        cls.starter = (EXAMPLE / "starter" / "data.py").read_text()

    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))

    def check(self, old="", new=""):
        self.assertIn(old, self.starter)
        (self.folder / "data.py").write_text(self.starter.replace(old, new) if old else self.starter)
        return self.trainer.check_data(self.folder, self.trainer.torch.device("cpu"), 512)

    def test_starter_passes_and_draws_its_samples(self):
        self.assertEqual(self.check()["shape"], (8, 32, 32))
        self.assertTrue((self.folder / "sheet.png").exists())

    def test_reports_what_to_fix(self):
        cases = {
            "import only math and torch": ("import math", "import math, os"),
            "open is not allowed": ("frames, height, width = SHAPE", "open('x')"),
            "__class__ is not allowed": ("height = x.std((1, 2, 3))", "x.__class__"),
            "must stay in": ("return torch.tanh(2 * state", "return 5 * torch.tanh(2 * state"),
            "same generator seed": ("torch.rand(n, 1, 1, generator=generator, device=device)", "torch.rand(n, 1, 1)"),
            "frame axis wraps": ("2 * math.pi * i / PERIOD", "2 * math.pi * i / PERIOD / 2.5"),
            "first and last frame are the same": ('(2 * state["clip"])', '(2 * state["clip"][:, [0, 1, 2, 3, 4, 5, 6, 0]])'),
            "must return float32": ('return torch.tanh(2 * state["clip"])', 'return torch.tanh(2 * state["clip"]).double()'),
            "simulation of at least 20 STEPS": ("STEPS = 7 * PERIOD", "STEPS = 8"),
            "the simulation does nothing": ('return torch.tanh(2 * state["clip"])',
                                            'return state["drips"][:, None].expand(-1, 8, -1, -1).tanh()'),
            "must be written out as plain values": ("RECORDS = {}", "RECORDS = dict()"),
            "at least 10 RECORDS": ("RECORDS = {}", 'RECORDS = {"Kauai": ("terrain", 22, -159, 60)}'),
        }
        for message, (old, new) in cases.items():
            with self.subTest(message), self.assertRaisesRegex(self.trainer.Rejected, message):
                self.check(old, new)

    def test_a_formula_drawn_over_time_is_sent_back(self):
        (self.folder / "data.py").write_text(FORMULA)
        with self.assertRaisesRegex(self.trainer.Rejected, "a formula drawn over time, not a simulation"):
            self.trainer.check_data(self.folder, self.trainer.torch.device("cpu"), 512)

    def test_login_example_is_a_simulation(self):
        (self.folder / "data.py").write_text((EXAMPLE / "examples" / "logins.py").read_text())
        found = self.trainer.check_data(self.folder, self.trainer.torch.device("cpu"), 512)
        self.assertEqual(found["shape"], (4, 32, 56))

    def test_records_must_shape_the_samples(self):
        import numpy as np
        y, x = np.mgrid[-1:1:128j, -1:1:128j]
        places = {name: (900 * np.exp(-3 * (x ** 2 + (1 + i % 5) * y ** 2)) - 200).astype(np.float32) for i, name in
                  enumerate(self.trainer.sources.read_records((EXAMPLE / "examples" / "land.py").read_text()))}
        land = (EXAMPLE / "examples" / "land.py").read_text()
        cpu = self.trainer.torch.device("cpu")
        # Few steps, because this test is about the records.
        land = land.replace("FILL, RAIN = 120, 260", "FILL, RAIN = 4, 16")
        with patch.object(self.trainer.sources, "load", return_value=(places, "Somebody")):
            (self.folder / "data.py").write_text(land)
            train, held, credits = self.trainer.load_records(self.trainer.Data(self.folder), cpu)
            self.assertFalse(train.keys() & held.keys())
            self.assertEqual(credits, "Somebody")
            self.trainer.check_origin(self.trainer.Data(self.folder), train, cpu)
            ignored = "height = torch.rand(n, 128, 128, generator=generator, device=device) * 900"
            (self.folder / "data.py").write_text(re.sub(r"height = places\[.*", ignored, land))
            with self.assertRaisesRegex(self.trainer.Rejected, "hardly change when every record is blank"):
                self.trainer.check_origin(self.trainer.Data(self.folder), train, cpu)

    def test_an_invisible_seam_does_not_spoil_the_score(self):
        torch, cpu = self.trainer.torch, self.trainer.torch.device("cpu")
        (self.folder / "data.py").write_text(self.starter)
        data = self.trainer.Data(self.folder)
        turn = torch.arange(32).view(1, 1, 1, -1) / 31 * 6.283185  # Both ends included, so real seams are zero.
        size = torch.rand(256, 1, 1, 1, generator=self.trainer.stream("cpu", 1)) * 0.5 + 0.4
        x = (size * torch.sin(turn)).expand(-1, 8, 32, 32).clone()
        score = self.trainer.Score(data, SimpleNamespace(train=x, held=x), cpu, 128)
        slight, torn = x[:128].clone(), x[:128].clone()
        slight[:, :, :, 0] += 0.02
        torn[:, :, :, 0] += 0.8
        self.assertLess(score.compare(slight)[1]["seams"], 0.5)
        self.assertGreater(score.compare(torn)[1]["seams"], 2)

    def test_training_set_is_made_once_and_keeps_some_out(self):
        torch, cpu = self.trainer.torch, self.trainer.torch.device("cpu")
        (self.folder / "data.py").write_text(self.starter)
        info = self.trainer.Bank.build(self.folder, cpu, 256)
        bank = self.trainer.Bank(self.folder, self.trainer.Data(self.folder))
        self.assertEqual((len(bank.train), len(bank.held)), (256, 128))
        distance, _ = self.trainer.nearest(bank.held.float(), bank.train, cpu)
        self.assertGreater(float(distance.min()), 0)
        again, which = self.trainer.nearest(bank.train[:5].float(), bank.train, cpu)
        self.assertEqual(which.tolist(), [0, 1, 2, 3, 4])
        with patch.object(self.trainer.Data, "simulate", side_effect=AssertionError("made twice")):
            self.assertEqual(self.trainer.Bank.build(self.folder, cpu, 256), info)
        (self.folder / "data.py").write_text(self.starter.replace("Ripples in a tray", "Other ripples"))
        with self.assertRaisesRegex(SystemExit, "does not belong to data.py"):
            self.trainer.Bank(self.folder, self.trainer.Data(self.folder))

    @unittest.skipIf(missing("hndl"), "needs hndl")
    def test_wrapping_generator_pads_with_the_opposite_edge(self):
        from hndl.torch import network
        torch = self.trainer.torch
        source = (EXAMPLE / "starter" / "generator-wrap.hndl").read_text()
        macro = source[source.index("def wrap"):source.index("h = linear")]
        pad = network(macro + "wrap(x, 7)", input_shape=("B", 3, 8, 8), output_shape=("B", 3, 10, 10), device="cpu")
        x = torch.randn(2, 3, 8, 8)
        self.assertTrue(torch.equal(pad(x), torch.nn.functional.pad(x, (1, 1, 1, 1), mode="circular")))

        smooth = (EXAMPLE / "starter" / "generator-wrap-smooth.hndl").read_text()
        macros = smooth[smooth.index("def wrap"):smooth.index("h = linear")]
        grow = network(macros + "grow(x, 15)", input_shape=("B", 3, 8, 8), output_shape=("B", 3, 16, 16), device="cpu")
        wrapped = torch.nn.functional.pad(x, (1, 1, 1, 1), mode="circular")
        bilinear = torch.nn.functional.interpolate(wrapped, scale_factor=2, mode="bilinear")[:, :, 2:-2, 2:-2]
        self.assertTrue(torch.allclose(grow(x), bilinear, atol=1e-6))
        for text in (source, smooth):
            whole = network(text, input_shape=("B", 32), output_shape=("B", 16, 32, 32), device="cpu")
            self.assertEqual(whole(torch.randn(2, 32)).shape, (2, 16, 32, 32))

    @unittest.skipIf(missing("hndl", "onnx", "onnxruntime"), "needs hndl, onnx and onnxruntime")
    def test_exported_model_keeps_local_paths_out(self):
        import onnxruntime
        torch = self.trainer.torch
        for name in ("critic.hndl", "generator.hndl", "training.json"):
            shutil.copy(EXAMPLE / "starter" / name, self.folder)
        (self.folder / "direction.txt").write_text("Waves.")
        self.check()
        data, settings = self.trainer.Data(self.folder), self.trainer.read_settings(self.folder)
        generator, _ = self.trainer.build(self.folder, data, settings, "cpu")
        codes = torch.randn(3, settings["z_dim"])
        result = {"generator_parameters": 1, "critic_parameters": 1, "steps": 1, "seconds": 1, "best_step": 1,
                  "score": 1, "floor": 1, "bank": 1}
        info = {"origin": "64 simulations", "credits": "Somebody"}
        self.trainer.write_page_files(self.folder, data, settings, generator, {"codes": codes}, result, info)
        facts = json.loads((self.folder / "gan.json").read_text())["facts"]
        self.assertEqual((facts["Data"], facts["Data credits"]), ("64 simulations", "Somebody"))
        model = (self.folder / "model.onnx").read_bytes()
        self.assertNotIn(b"site-packages", model)
        self.assertNotIn(b"stack_trace", model)
        session = onnxruntime.InferenceSession(model, providers=["CPUExecutionProvider"])
        [drawn] = session.run(None, {session.get_inputs()[0].name: codes.numpy()})
        with torch.no_grad():
            self.assertTrue(torch.allclose(torch.from_numpy(drawn), generator(codes), atol=1e-4))

    @unittest.skipIf(missing("hndl"), "needs hndl")
    def test_hndl_errors_go_back_to_the_model(self):
        for name in ("critic.hndl", "generator.hndl", "training.json"):
            shutil.copy(EXAMPLE / "starter" / name, self.folder)
        self.check()
        data = self.trainer.Data(self.folder)
        settings = self.trainer.read_settings(self.folder)
        generator, critic = self.trainer.build(self.folder, data, settings, "cpu")
        self.assertEqual(critic(generator(self.trainer.torch.zeros(2, settings["z_dim"]))).shape, (2, 1))
        text = (self.folder / "generator.hndl").read_text()
        (self.folder / "generator.hndl").write_text(text.replace("reshape(256, 4, 4)", "reshape(256, 5, 5)"))
        with self.assertRaisesRegex(self.trainer.Rejected, "HNDL rejected generator.hndl"):
            self.trainer.build(self.folder, data, settings, "cpu")
        (self.folder / "training.json").write_text(json.dumps({**settings, "batch_size": 9999}))
        with self.assertRaisesRegex(self.trainer.Rejected, "batch_size must be an integer from 32 to 256"):
            self.trainer.read_settings(self.folder)


if __name__ == "__main__":
    unittest.main()
