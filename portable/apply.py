from pathlib import Path

from patchling import apply_anchored

HERE = Path(__file__).resolve().parent


def read(name):
    return (HERE / name).read_bytes().decode("utf-8")


files = {path: read(f"project/{path}") for path in ("docs/usage.md", "settings.toml")}

updated = apply_anchored(read("change.patch"), files)
for path in sorted(updated):
    print(f"== {path}\n{updated[path]}", end="")

try:
    apply_anchored(read("stale.patch"), files)
except ValueError as error:
    # Every local refusal is a ValueError. Newer versions add code and path.
    code = getattr(error, "code", None) or "no code in this version"
    path = getattr(error, "path", None) or ""
    print(f"== stale.patch\nrefused: {code} {path}".rstrip())
else:
    raise SystemExit("The stale patch was applied")
