"""Execute the notebook's local path with the installed package, blocking network requests."""
import json
from pathlib import Path
from unittest.mock import patch


def main():
    notebook = json.loads(Path(__file__).with_name("catalog.ipynb").read_text(encoding="utf-8"))
    namespace = {}
    with patch("socket.socket.connect", side_effect=AssertionError("Unexpected network call")), patch(
        "getpass.getpass", side_effect=AssertionError("Unexpected key prompt")
    ):
        for cell in notebook["cells"]:
            if cell["cell_type"] != "code":
                continue
            assert not cell["outputs"] and cell["execution_count"] is None
            if cell["id"] == "install":
                continue  # Install the version pinned by this cell before running this script.
            source = compile("".join(cell["source"]), f"catalog.ipynb#{cell['id']}", "exec")
            exec(source, namespace)
            if cell["id"] == "filter":
                assert not namespace["LIVE"]
                assert len(namespace["result"].decisions) == 200
                assert namespace["result"].files == namespace["project"]
                exec(source, namespace)
                assert all(row.cached for row in namespace["result"].decisions)
    expected = {path: text.replace("page_size", "books_per_page") for path, text in namespace["project"].items()}
    assert namespace["updated"] == expected
    print("Verified all three edited files and 200 cache hits.")


if __name__ == "__main__":
    main()
