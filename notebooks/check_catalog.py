"""Exercise the notebook's local path and session changes without network requests."""
import json
from pathlib import Path
from unittest.mock import Mock, patch


def main():
    notebook = json.loads(Path(__file__).with_name("catalog.ipynb").read_text(encoding="utf-8"))
    namespace = {}
    cells = {}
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
            cells[cell["id"]] = "".join(cell["source"])
            exec(source, namespace)
            if cell["id"] == "filter":
                assert not namespace["LIVE"]
                assert len(namespace["result"].decisions) == 200
                assert namespace["result"].files == namespace["project"]
                exec(source, namespace)
                assert all(row.cached for row in namespace["result"].decisions)
        expected = {path: text.replace("page_size", "books_per_page") for path, text in namespace["project"].items()}
        assert namespace["updated"] == expected

        # Switching modes and rerunning just the filter must not reuse local decisions.
        live = cells["connect"].replace("LIVE = False", "LIVE = True", 1)
        with patch("getpass.getpass", return_value="fixture"):
            exec(live, namespace)
        assert not namespace["diff"] and namespace["updated"] is None
        rejected = RuntimeError("denied")
        rejected.status_code = 401
        with patch.dict(namespace, {"call_llm": Mock(side_effect=rejected)}):
            try:
                exec(cells["filter"], namespace)
            except RuntimeError as error:
                assert "Filter stopped" in str(error)
            else:
                raise AssertionError("A rejected live session must stop the filter")
            assert 1 <= namespace["call_llm"].call_count <= 4
            for request in namespace["call_llm"].call_args_list:
                assert request.kwargs["model"] == "tencent/hy4-flash"
                assert request.kwargs["reasoning_effort"] == "none"
            assert namespace["result"] is None

        with patch("getpass.getpass", return_value=""):
            try:
                exec(live, namespace)
            except ValueError as error:
                assert "key" in str(error)
            else:
                raise AssertionError("Blank key accepted")
        assert not namespace["model_options"]
    print("Verified three edits, 200 cache hits, session changes and rejected credentials.")


if __name__ == "__main__":
    main()
