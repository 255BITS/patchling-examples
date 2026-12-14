"""Try one Patchling change in a temporary directory. Defaults to a recorded diff."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

FILES = {"rules.txt": "Win at 10 points.\n", "goal.json": '{"points":10}\n'}
EXPECTED = {name: text.replace("10", "12") for name, text in FILES.items()}
PATCH = """--- a/rules.txt
+++ b/rules.txt
@@ -1 +1 @@
-Win at 10 points.
+Win at 12 points.
--- a/goal.json
+++ b/goal.json
@@ -1 +1 @@
-{"points":10}
+{"points":12}
"""
GOAL = "In rules.txt and goal.json replace 10 with 12. Preserve all formatting. Change nothing else."


def show_usage(output):
    """Print only reported counts. Never echo model responses or the CLI environment."""
    try:
        receipt = json.loads(output)
        if receipt["version"] != 1 or receipt["ok"] is not True or receipt["apply"]["failed"]:
            raise ValueError()
        for stage in ("filter", "generation", "repair"):
            entry = receipt.get(stage)
            if stage == "filter" and entry is None:
                continue
            if entry is None:
                print(f"{stage.capitalize()} usage unavailable.")
                continue
            if stage == "repair" and not entry["requests"]:
                print("All edits matched locally.")
                continue
            counts = entry["prompt_tokens"], entry["completion_tokens"]
            if any(type(value) is not int or value < 0 for value in counts):
                raise ValueError()
            print(f"{stage.capitalize()} reported {counts[0]} input and {counts[1]} output tokens.")
            if stage == "repair" and entry["with_usage"] < entry["requests"]:
                print("Some repair requests lack usage counts.")
    except (KeyError, ValueError, TypeError):
        raise SystemExit("Could not verify the Patchling application report.") from None


def run(live, decisions=False):
    if decisions and not live:
        raise SystemExit("--decisions requires --live. No provider request sent.")
    binary = "patchling" if live else "patchling-apply"
    cli = shutil.which(binary)
    if not cli:
        raise SystemExit(f"Install {binary} following the walkthrough README.")
    cli = os.path.abspath(cli)
    env = {k: os.environ[k] for k in ("PATH", "SYSTEMROOT", "LANG", "LC_ALL") if k in os.environ}
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory) / "project"
        root.mkdir()
        proposal = root.parent / "attempt.patch"
        for name, original in FILES.items():
            (root / name).write_text(original, encoding="utf-8")

        def invoke(*flags):
            result = subprocess.run(
                [cli, *flags], cwd=root, env=env, stdin=subprocess.DEVNULL,
                capture_output=True, text=True, errors="replace",
            )
            if result.returncode:
                raise SystemExit(f"{binary} failed (exit {result.returncode}). Check the installation and model access.")
            return result.stdout

        if live:
            key = os.environ.get("OPENAI_API_KEY", "").strip()
            if not key:
                raise SystemExit("Set OPENAI_API_KEY on this machine before using --live.")
            help_text = invoke("--help")
            required = ["--openai", "--reasoning-effort", "--apply-reasoning-effort",
                        "--save-diff", "--local-first", "--apply-json"]
            selection = []
            if decisions:
                required.extend(["--filter-api", "--filter-threshold", "--filter-keep", "--filter-no-score-kept"])
                selection = ["--filter-relevant", "--filter-api", "decisions", "--filter-threshold", "0.1",
                             "--filter-keep", "goal.json", "--filter-no-score-kept"]
            if not all(flag in help_text for flag in required):
                raise SystemExit("Install the pinned Patchling revision first. No provider request sent.")
            env["OPENAI_API_KEY"] = key
            output = invoke(
                "--openai", "--apply", "--apply-json", "--nobeep", "--local-first", "--save-diff", str(proposal),
                *selection,
                "--model", "gpt-6.3-astra", "--reasoning-effort", "xhigh",
                "--applymodel", "gpt-6-luna", "--apply-reasoning-effort", "none",
                "--max_tokens", "12000", GOAL, *FILES,
            )
            show_usage(output)
            if proposal.is_symlink() or not proposal.is_file() or not proposal.read_bytes().strip():
                raise SystemExit("Expected the original generated proposal outside the project.")
        else:
            invoke("--local-only", "--nobeep", "--diff", PATCH)

        if set(root.iterdir()) != {root / name for name in EXPECTED}:
            raise SystemExit("Unexpected paths in the preview.")
        for name, expected in EXPECTED.items():
            path = root / name
            if path.is_symlink() or path.read_text(encoding="utf-8") != expected:
                raise SystemExit(f"Unexpected change to {name}.")
        print("Verified the two files in a temporary directory.")
        for name, text in EXPECTED.items():
            print(name, text.strip())


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--live", action="store_true", help="Send both samples to OpenAI. May incur charges.")
    parser.add_argument("--decisions", action="store_true",
                        help="With --live, score rules.txt using OpenAI Decisions and always keep goal.json. Costs extra.")
    args = parser.parse_args()
    run(args.live, args.decisions)


if __name__ == "__main__":
    main()
