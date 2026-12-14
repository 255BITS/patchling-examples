"""Exercise both CLI paths without network access or provider credentials."""
import importlib.util
import os
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch


SCRIPT = Path(__file__).resolve().parents[1] / "direct-openai" / "walkthrough.py"
spec = importlib.util.spec_from_file_location("walkthrough", SCRIPT)
walkthrough = importlib.util.module_from_spec(spec)
spec.loader.exec_module(walkthrough)


class WalkthroughTests(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self.help = ("--openai --reasoning-effort --apply-reasoning-effort --local-first "
                     "--save-diff --filter-api --filter-threshold")
        self.save = True
        self.extra = False
        self.enterContext(patch.dict(os.environ, {
            "OPENAI_API_KEY": "direct-test-key",
            "PATCHLING_LLM_API_KEY": "other-test-key",
        }))
        self.enterContext(patch("shutil.which", side_effect=lambda cli: "/bin/" + cli))
        self.enterContext(patch("subprocess.run", side_effect=self.execute))
        self.enterContext(patch("builtins.print"))

    def execute(self, args, *, cwd, env, **kwargs):
        self.calls.append((args, cwd, dict(env)))
        self.assertNotIn("other-test-key", env.values())
        self.assertNotIn("direct-test-key", " ".join(args))
        self.assertEqual({p.name: p.read_text() for p in cwd.iterdir()}, walkthrough.FILES)
        if args[-1] == "--help":
            return subprocess.CompletedProcess(args, 0, stdout=self.help)
        if "--save-diff" in args and self.save:
            output = Path(args[args.index("--save-diff") + 1])
            self.assertEqual(output.parent, cwd.parent)
            output.write_text(walkthrough.PATCH)
        for name, value in walkthrough.EXPECTED.items():
            (cwd / name).write_text(value)
        if self.extra:
            (cwd / "extra").touch()
        return subprocess.CompletedProcess(args, 0, stdout="")

    def test_recording_is_local_even_with_keys(self):
        walkthrough.run(False)
        [(args, cwd, env)] = self.calls
        self.assertEqual(args[1:], ["--local-only", "--nobeep", "--diff", walkthrough.PATCH])
        self.assertEqual(Path(args[0]).name, "patchling-apply")
        self.assertNotIn("OPENAI_API_KEY", env)
        self.assertFalse(cwd.exists())

    def test_explicit_live_run_binds_the_key_only_for_generation_and_repair(self):
        walkthrough.run(True)
        [(_, _, check_env), (args, cwd, live_env)] = self.calls
        self.assertNotIn("OPENAI_API_KEY", check_env)
        self.assertEqual(live_env["OPENAI_API_KEY"], "direct-test-key")
        self.assertEqual(Path(args[0]).name, "patchling")
        self.assertIn("--openai", args)
        self.assertIn("--apply", args)
        self.assertIn("--local-first", args)
        self.assertIn("--save-diff", args)
        self.assertNotIn("--filter-api", args)
        for flag, expected in [
            ("--model", "gpt-6.3-astra"), ("--reasoning-effort", "xhigh"),
            ("--applymodel", "gpt-6-luna"), ("--apply-reasoning-effort", "none"),
        ]:
            self.assertEqual(args[args.index(flag) + 1], expected)
        self.assertEqual(args[-2:], list(walkthrough.FILES))
        self.assertFalse(cwd.exists())

    def test_old_cli_stops_before_live_request(self):
        self.help = "--apply"
        with self.assertRaisesRegex(SystemExit, "pinned"):
            walkthrough.run(True)
        self.assertEqual(len(self.calls), 1)
        self.assertNotIn("OPENAI_API_KEY", self.calls[0][2])

    def test_scored_selection_requires_a_separate_opt_in(self):
        with self.assertRaisesRegex(SystemExit, "requires --live"):
            walkthrough.run(False, decisions=True)
        self.assertFalse(self.calls)
        walkthrough.run(True, decisions=True)
        args, cwd, _ = self.calls[-1]
        self.assertIn("--filter-relevant", args)
        self.assertEqual(args[args.index("--filter-api") + 1], "decisions")
        self.assertEqual(args[args.index("--filter-threshold") + 1], "0.1")
        self.assertNotIn("--filter-reasoning-effort", args)
        self.assertFalse(cwd.parent.exists())

    def test_missing_proposal_fails_verification(self):
        self.save = False
        with self.assertRaisesRegex(SystemExit, "original generated proposal"):
            walkthrough.run(True)

    def test_no_fallback_to_other_provider(self):
        del os.environ["OPENAI_API_KEY"]
        with self.assertRaisesRegex(SystemExit, "OPENAI_API_KEY"):
            walkthrough.run(True)
        self.assertFalse(self.calls)

    def test_unexpected_path_fails_verification(self):
        self.extra = True
        with self.assertRaisesRegex(SystemExit, "Unexpected paths"):
            walkthrough.run(False)
        self.assertFalse(self.calls[0][1].exists())
