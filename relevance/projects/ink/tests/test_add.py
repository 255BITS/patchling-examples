import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def run_ink(*args, notebook):
    return subprocess.run(
        [sys.executable, "-m", "ink", "--notebook", str(notebook), *args],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )


class AddTests(unittest.TestCase):
    def test_empty_body_is_accepted(self):
        with tempfile.TemporaryDirectory() as tmp:
            notebook = Path(tmp) / "notes.json"
            result = run_ink("add", "--title", "Blank", "--body", "   ", notebook=notebook)
            self.assertEqual(result.returncode, 0, result.stderr)
            notes = json.loads(notebook.read_text(encoding="utf-8"))["notes"]
            self.assertEqual(len(notes), 1)
            self.assertEqual(notes[0]["body"], "   ")

    def test_tags_are_stored(self):
        with tempfile.TemporaryDirectory() as tmp:
            notebook = Path(tmp) / "notes.json"
            result = run_ink(
                "add",
                "--title", "Market",
                "--body", "lemons",
                "--tag", "errand",
                "--tag", "food",
                notebook=notebook,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            note = json.loads(notebook.read_text(encoding="utf-8"))["notes"][0]
            self.assertEqual(note["tags"], ["errand", "food"])


if __name__ == "__main__":
    unittest.main()
