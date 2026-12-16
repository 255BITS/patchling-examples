"""Recover a three-file proposal without a provider. Run with Python 3.10+."""

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

PROPOSAL = """\
--- a/steps
+++ b/steps
@@ -90,4 +90,5 @@
 start
 ready
-old
+new
 finish
--- a/labels
+++ b/labels
@@ -1,3 +1,4 @@
 menu
-Open
+Load
+Save
 close
@@ -4,3 +5,3 @@
 footer
-Exit
+Quit
 end
--- a/title
+++ b/title
@@ -1,3 +1,3 @@
 header
-Welcome
+Library
 body
"""

INITIAL = {
    "steps": b"start\nready\n// Keep this note.\nold\nfinish\n",
    "labels": b"menu\r\nOpen\r\nclose\r\nfooter\r\nLeave\r\nend\r\n",
    "title": b"header\nLibrary\nbody\n",
}
EXPECTED = {
    "steps": INITIAL["steps"].replace(b"old", b"new"),
    "labels": b"menu\r\nLoad\r\nSave\r\nclose\r\nfooter\r\nQuit\r\nend\r\n",
    "title": INITIAL["title"],
}


def snapshot(root):
    return {p: (p.stat().st_ino, p.stat().st_mtime_ns, p.read_bytes())
            for p in root.rglob("*") if p.is_file()}


def demonstrate(root, cli):
    project = root / "project"
    project.mkdir()
    for path, data in INITIAL.items():
        (project / path).write_bytes(data)
    (root / "proposal.patch").write_bytes(PROPOSAL.encode())
    env = {"PATH": os.defpath, "HOME": str(root), "XDG_STATE_HOME": str(root / "state")}
    if os.name == "nt":
        env["SystemRoot"] = os.environ["SystemRoot"]

    def run(*options, expected=0):
        result = subprocess.run(
            [cli, "--diagnostics", "--nobeep", *options], stdin=subprocess.DEVNULL,
            cwd=project, env=env, capture_output=True, text=True, check=False, timeout=30,
        )
        if result.returncode != expected:
            raise RuntimeError(f"Unexpected exit {result.returncode}. {result.stderr}")
        report = json.loads(result.stdout)
        assert report["version"] == 2 and report["ok"] == (expected == 0)
        assert report["repair"]["requests"] == report["recovery"]["repairs"] == 0
        return report

    first = run("--recovery-dir", "../run", "../proposal.patch", expected=1)
    assert first["apply"]["changed"] == ["steps"]
    assert first["apply"]["failed"] == ["labels"]
    assert first["apply"]["unchanged"] == ["title"]
    saved, matched, pending, done = first["hunks"]
    assert saved["method"] == "comment_gap" and done["status"] == "satisfied"
    assert matched["status"] == "matched" and pending["reason"] == "deletion_mismatch"
    assert pending["source_line"] == 5 and pending["staged"] == [5, 3]
    assert (project / "steps").read_bytes() == EXPECTED["steps"]
    labels = project / "labels"
    assert labels.read_bytes() == INITIAL["labels"]
    print("Applied steps. Kept the comment and skipped the completed title.")
    print("Staged Load and Save. The live labels file still has Leave on line 5.")

    # The reviewer chooses Quit in the pending block. Preserve all other bytes.
    labels.write_bytes(labels.read_bytes().replace(b"Leave", b"Quit"))
    before = snapshot(root)
    resume = ("--resume", "../run")
    run(*resume, "--check")
    assert snapshot(root) == before
    check = (
        "from pathlib import Path\n"
        f"expected = {EXPECTED!r}\n"
        "raise SystemExit(any(Path(p).read_bytes() != data for p, data in expected.items()))"
    )
    validator = [sys.executable, "-I", "-c", check]
    options = (*resume, "--local-only", "--validate", json.dumps(validator))
    second = run(*options)
    assert second["apply"]["changed"] == ["labels"]
    assert second["validation"][0]["status"] == "passed"
    assert {name: (project / name).read_bytes() for name in EXPECTED} == EXPECTED
    print("Resolved Quit and resumed offline. All three files passed validation.")
    complete = snapshot(root)
    last = run(*options)
    assert last["apply"]["changed"] == [] and snapshot(root) == complete
    assert last["validation"] == second["validation"]
    print("Repeated resume made 0 writes and 0 model requests.")


if __name__ == "__main__":
    executable = os.environ.get("PATCHLING_APPLY") or shutil.which("patchling-apply")
    if not executable:
        raise SystemExit("Install Patchling 0.9.9 or newer, or set PATCHLING_APPLY.")
    with tempfile.TemporaryDirectory() as temp:
        demonstrate(Path(temp).resolve(), Path(executable).resolve(strict=True))
