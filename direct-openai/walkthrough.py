"""Try one Patchling change in a temporary directory. Defaults to a recorded diff."""
import argparse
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


def run(live):
    binary = "patchling" if live else "patchling-apply"
    cli = shutil.which(binary)
    if not cli:
        raise SystemExit(f"Install {binary} following the walkthrough README.")
    cli = os.path.abspath(cli)
    env = {k: os.environ[k] for k in ("PATH", "SYSTEMROOT", "LANG", "LC_ALL") if k in os.environ}
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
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
            if not all(flag in help_text for flag in ("--openai", "--reasoning-effort", "--apply-reasoning-effort")):
                raise SystemExit("Install the pinned Patchling revision first. No provider request sent.")
            env["OPENAI_API_KEY"] = key
            invoke(
                "--openai", "--apply", "--nobeep",
                "--model", "gpt-6.3-astra", "--reasoning-effort", "xhigh",
                "--applymodel", "gpt-6-luna", "--apply-reasoning-effort", "none",
                "--max_tokens", "12000", GOAL, *FILES,
            )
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
    run(parser.parse_args().live)


if __name__ == "__main__":
    main()
