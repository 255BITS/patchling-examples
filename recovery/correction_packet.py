"""Review a skipped return and finish one file without any provider calls."""

import json
import os
import shutil
import subprocess
import tempfile
from difflib import unified_diff
from pathlib import Path

OLD = "import X\n\nprepare\nwork\nfinish\ncommit\nreport\ncleanup\nexit\n"
SOURCE = "module\n\n" + OLD.replace("work\n", "work\nreturn\n") + "\nuntitled\n"
STAGED = SOURCE.replace("untitled", "Launch")
ANSWER = STAGED.replace("prepare\nwork\nreturn\nfinish", "stage\napply\nreturn")


def diff(path, old, new):
    return "".join(unified_diff(old.splitlines(True), new.splitlines(True), f"a/{path}", f"b/{path}", n=8))


def demonstrate(root, cli):
    project = root / "project"
    project.mkdir()
    done, steps = project / "title", project / "steps"
    done.write_bytes(b"Draft\n")
    steps.write_bytes(SOURCE.encode())
    # The author did not see the return. The separate title edit and the
    # last hunk still match the live files.
    proposal = (diff("title", "Draft\n", "Ready\n")
                + diff("steps", OLD, OLD.replace("prepare\nwork\nfinish", "stage\napply"))
                + "@@ -11 +10 @@\n-untitled\n+Launch\n")
    (root / "proposal.patch").write_bytes(proposal.encode())
    env = {"PATH": os.defpath, "HOME": str(root), "XDG_STATE_HOME": str(root / "state")}
    if os.name == "nt":
        env["SystemRoot"] = os.environ["SystemRoot"]

    def run(*flags, expected=0):
        process = subprocess.run(
            [cli, "--diagnostics", "--nobeep", *flags], cwd=project, env=env,
            stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=30,
        )
        if process.returncode != expected:
            raise RuntimeError(f"Unexpected exit {process.returncode}. {process.stderr}")
        report = json.loads(process.stdout)
        assert report["ok"] == (expected == 0)
        assert report["recovery"]["generations"] == report["recovery"]["repairs"] == 0
        return report

    first = run("--recovery-dir", "../run", "../proposal.patch", expected=1)
    assert first["apply"]["changed"] == ["title"] and done.read_bytes() == b"Ready\n"
    completed = done.stat()
    gap = first["hunks"][1]
    assert gap["reason"] == "unverified_gap" and gap["source_line"] == 7
    assert gap["gaps"] == [{"source": [7, 1], "patch_row": 5}]
    print("The patch skipped return on line 7. The live steps file is unchanged.")

    resume = ("--resume", "../run")
    export = (*resume, "--export-pending", "steps")
    packet = ("--packet", "../input.json")
    preview = run(*export)["packet"]
    assert not preview["saved"] and not (root / "input.json").exists()
    assert run(*export, *packet)["packet"] == dict(preview, saved=True)
    raw = (root / "input.json").read_bytes()
    data = json.loads(raw)
    assert len(raw) == preview["bytes"] and data["staged_text"] == STAGED
    assert data["expected_output_paths"] == ["steps"] and not data["dependencies"]
    assert len(data["staged_hunks"]) == len(data["pending_hunks"]) == 1
    print("The packet includes Launch and the failed hunk. Only steps may change.")

    # This is a separate human decision. Review the answer against the
    # private stage, then let the CLI check its scope before publishing.
    reply = root / "answer.patch"
    stage = (*resume, *packet, "--stage-correction", "../answer.patch")
    reply.write_bytes(diff("title", "Ready\n", "Oops\n").encode())
    assert run(*stage, expected=1)["errors"] == [{"reason": "correction_out_of_scope"}]
    reply.write_bytes(diff("steps", data["staged_text"], ANSWER).encode())
    assert not run(*stage, "--check")["packet"]["staged"]
    assert run(*stage)["packet"]["staged"] and steps.read_bytes() == SOURCE.encode()
    assert run(*resume, "--local-only")["apply"]["changed"] == ["steps"]
    assert not run(*resume, "--local-only")["apply"]["changed"]
    assert steps.read_bytes() == ANSWER.encode() and done.read_bytes() == b"Ready\n"
    assert os.path.samestat(completed, done.stat()) and completed.st_mtime_ns == done.stat().st_mtime_ns
    print("Kept return and Launch. Applied steps once. No model requests.")


if __name__ == "__main__":
    executable = os.environ.get("PATCHLING_APPLY") or shutil.which("patchling-apply")
    if not executable or "--export-pending" not in subprocess.check_output([executable, "--help"], text=True):
        raise SystemExit("Use a development build with --export-pending. Set PATCHLING_APPLY to select it.")
    with tempfile.TemporaryDirectory() as temp:
        demonstrate(Path(temp).resolve(), Path(executable).resolve(strict=True))
