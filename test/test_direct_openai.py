"""Exercise both CLI paths without network access or provider credentials."""
import importlib.util
import json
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
                     "--save-diff --apply-json --filter-api --filter-threshold --filter-keep --filter-no-score-kept")
        self.report = {"version": 1, "ok": True, "apply": {"failed": []},
                       "generation": {"prompt_tokens": 54, "completion_tokens": 26},
                       "repair": {"requests": 0}}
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
        return subprocess.CompletedProcess(args, 0, stdout=json.dumps(self.report) if "--apply-json" in args else "")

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
        self.assertIn("--apply-json", args)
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
        self.assertEqual(args[args.index("--filter-keep") + 1], "goal.json")
        self.assertIn("--filter-no-score-kept", args)
        self.assertNotIn("--filter-reasoning-effort", args)
        self.assertFalse(cwd.parent.exists())

    def test_report_failure_stops_even_if_files_match(self):
        self.report["apply"]["failed"] = ["rules.txt"]
        with self.assertRaisesRegex(SystemExit, "application report"):
            walkthrough.run(True)
        self.assertFalse(self.calls[-1][1].parent.exists())

    def test_missing_and_partial_counts(self):
        self.report["generation"] = None
        self.report["filter"] = {"prompt_tokens": 14, "completion_tokens": 0}
        self.report["repair"] = {"requests": 2, "with_usage": 1, "prompt_tokens": 31, "completion_tokens": 9}
        with patch("builtins.print") as report:
            walkthrough.run(True, decisions=True)
        report.assert_any_call("Filter reported 14 input and 0 output tokens.")
        report.assert_any_call("Generation usage unavailable.")
        report.assert_any_call("Some repair requests lack usage counts.")

    def test_missing_new_filter_flag_stops_before_spending(self):
        self.help = self.help.replace("--filter-no-score-kept", "")
        with self.assertRaisesRegex(SystemExit, "pinned"):
            walkthrough.run(True, decisions=True)
        self.assertEqual(len(self.calls), 1)
        self.assertNotIn("OPENAI_API_KEY", self.calls[0][2])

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

    def staged_call(self, args, *, cwd, env, **kwargs):
        if args[-1] == "--help":
            return self.execute(args, cwd=cwd, env=env, **kwargs)
        self.calls.append((args, cwd, dict(env)))
        name = {"settings": "goal.json", "display": "rules.txt"}[cwd.name]
        expected = walkthrough.FILES.copy()
        if name == "rules.txt":
            expected["goal.json"] = walkthrough.EXPECTED["goal.json"]
        self.assertEqual({p.name: p.read_text() for p in cwd.iterdir()}, expected)
        if "--apply-json" in args:
            proposal = Path(args[args.index("--save-diff") + 1])
            self.assertEqual(proposal, cwd.with_suffix(".patch"))
            proposal.write_text(walkthrough.RECORDINGS[name])
        (cwd / name).write_bytes(walkthrough.EXPECTED[name].encode())
        return subprocess.CompletedProcess(args, 0, stdout=json.dumps(self.report))

    def test_staged_recording_stays_offline_and_uses_distinct_copies(self):
        with patch("subprocess.run", side_effect=self.staged_call):
            walkthrough.run(False, staged=True)
        self.assertEqual(len(self.calls), 2)
        self.assertNotEqual(self.calls[0][1], self.calls[1][1])
        for (args, cwd, env), name in zip(self.calls, ["goal.json", "rules.txt"]):
            self.assertNotIn("OPENAI_API_KEY", env)
            self.assertEqual(args[1:], ["--local-only", "--nobeep", "--diff", walkthrough.RECORDINGS[name]])
            self.assertFalse(cwd.exists())

    def test_live_passes_get_separate_inputs_and_a_verified_value(self):
        with patch("subprocess.run", side_effect=self.staged_call):
            walkthrough.run(True, staged=True)
        [(_, _, first), (settings, _, _), (display, _, _)] = self.calls
        self.assertNotIn("OPENAI_API_KEY", first)
        self.assertEqual(settings[-1], "goal.json")
        self.assertNotIn("rules.txt", settings)
        self.assertEqual(display[-1], "rules.txt")
        self.assertNotIn("goal.json", display)
        self.assertIn("verified target is 12", display[-2])
        for command in settings, display:
            self.assertIn("--apply-json", command)
            self.assertNotIn("--filter-relevant", command)

    def test_wrong_file_in_pass_one_stops_before_next_request(self):
        with self.assertRaisesRegex(SystemExit, "Unexpected change to rules.txt"):
            # This mock applies both changes together, ahead of the allowed step.
            walkthrough.run(True, staged=True)
        self.assertEqual(len(self.calls), 2)  # Help and the first generation.

    def test_bad_second_pass_leaves_verified_directory_alone(self):
        def changed(args, *, cwd, env, **kwargs):
            result = self.staged_call(args, cwd=cwd, env=env, **kwargs)
            if cwd.name == "display":
                (cwd / "goal.json").write_text("bad proposal")
                checked = cwd.parent / "settings" / "goal.json"
                self.assertEqual(checked.read_text(), walkthrough.EXPECTED["goal.json"])
            return result

        with patch("subprocess.run", side_effect=changed):
            with self.assertRaisesRegex(SystemExit, "Unexpected change to goal.json"):
                walkthrough.run(False, staged=True)
        self.assertEqual(len(self.calls), 2)

    def test_staged_mode_rejects_scoring_before_spending(self):
        with self.assertRaisesRegex(SystemExit, "Omit --decisions"):
            walkthrough.run(True, decisions=True, staged=True)
        self.assertFalse(self.calls)
