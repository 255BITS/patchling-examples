#!/usr/bin/env python3
"""Runnable usage of filter_relevant, then generate_diff / smartapply.

    python relevance/example.py --check
    python relevance/example.py --list
    python relevance/example.py --project ink --task search-tag --dry-run
    PATCHLING_LLM_API_KEY=sk-nano-... python relevance/example.py --project ink --task search-tag
    python relevance/example.py --project ink --task search-tag --apply --out /tmp/ink-filter.json

--check and --dry-run do not call a model. A live run asks the cheap model
about each file, then (with --apply) uses the kept files for generate_diff
and smartapply in memory. Unclear answers keep the file.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

# Allow `python relevance/example.py` from the repo root without installing.
sys.path.insert(0, str(Path(__file__).resolve().parent))

from corpus_check import CORPUS_PATH, load_corpus, load_project, score_run, validate_corpus
from filter_relevant import CHEAP_MODEL, build_prompt, filter_relevant, post_chat


def report_path(name: str | Path) -> Path:
    path = Path(name)
    if path.is_symlink() or (path.exists() and (not path.is_file() or path.stat().st_nlink > 1)):
        raise ValueError("Choose a writable --out file. Links are not supported.")
    path = path.resolve()
    if path == CORPUS_PATH or path.is_relative_to(CORPUS_PATH.parent / "projects"):
        raise ValueError("Choose an --out file outside the sample projects and separate from corpus.json.")
    if not path.parent.is_dir() or not os.access(path if path.exists() else path.parent, os.W_OK):
        raise ValueError(f"Cannot write --out {name}. Choose a file in a writable directory.")
    return path


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run the opt-in relevance filter on a labeled sample project.", allow_abbrev=False)
    parser.add_argument("--check", action="store_true", help="validate the hand-labeled corpus and exit")
    parser.add_argument("--list", action="store_true", help="list projects and tasks")
    parser.add_argument("--score", metavar="FILE", help="score a decisions JSON file written by --out")
    parser.add_argument("--project", help="sample project id (shelf, ink, pantry)")
    parser.add_argument("--task", help="task id inside that project")
    parser.add_argument("--dry-run", action="store_true", help="print the yes/no prompt for the first file and exit")
    parser.add_argument("--apply", action="store_true", help="generate_diff + smartapply in memory on kept files (additional charges possible)")
    parser.add_argument("--model", help=f"cheap filter model (default {CHEAP_MODEL}, 1024 output tokens, Hy4 Flash effort none)")
    parser.add_argument("--diff-model", default=None, help="model for generate_diff / smartapply")
    parser.add_argument("--out", help="write {project, task, decisions} JSON a benchmark can score")
    args = parser.parse_args(argv)
    if (args.check or args.list or args.score) and sum(bool(v) for v in vars(args).values()) > 1:
        parser.error("Use --check, --list, or --score FILE alone. To preview a task, use --project ID --task ID --dry-run.")
    if args.dry_run and (args.apply or args.out):
        parser.error("--dry-run only prints a prompt. Remove --apply and --out.")
    for name, value in vars(args).items():
        if isinstance(value, str) and not value.strip():
            parser.error(f"--{name.replace('_', '-')} needs a value.")
    if args.out:
        try:
            args.out = report_path(args.out)
        except (OSError, ValueError) as exc:
            parser.error(str(exc))
    args.model = args.model or CHEAP_MODEL
    return args


def cmd_check(corpus: dict) -> int:
    errors = validate_corpus(corpus)
    if errors:
        for error in errors:
            print(f"error: {error}", file=sys.stderr)
        return 1
    print(f"corpus ok ({len(corpus['projects'])} projects)")
    return 0


def cmd_list(corpus: dict) -> int:
    for project in corpus["projects"]:
        print(f"{project['id']}  {project['name']}")
        for task in project["tasks"]:
            print(f"  {task['id']}" + (" (filter only)" if task.get("filterOnly") else ""))
            print(f"    relevant: {', '.join(task['relevant'])}")
    return 0


def live_filter(files: dict[str, str], task: str, model: str):
    try:
        import patchling
    except ImportError:
        print("error: pip install patchling  (needed for a live filter; --check and --dry-run do not need it)", file=sys.stderr)
        return None
    api_key = patchling.resolve_api_key(os.getenv("PATCHLING_LLM_API_KEY"))
    if not api_key or not api_key.strip():
        print("error: set PATCHLING_LLM_API_KEY, or pass --dry-run to preview the prompt", file=sys.stderr)
        return None
    base_url = patchling.resolve_base_url(os.getenv("PATCHLING_LLM_BASE_URL"))
    rejection = None

    def request(**kwargs):
        nonlocal rejection
        if rejection:
            raise RuntimeError(rejection)
        try:
            return post_chat(**kwargs)
        except RuntimeError as exc:
            status = getattr(exc, "status", None)
            if status in (401, 402, 403):
                action = "Check your balance." if status == 402 else "Check PATCHLING_LLM_API_KEY."
                rejection = f"Filter stopped (HTTP {status}). {action}"
                raise RuntimeError(rejection) from None
            raise

    def on_decision(decision: dict) -> None:
        if rejection:
            return
        if decision["uncertain"]:
            mark = "keep?"
        elif decision["relevant"]:
            mark = "yes"
        else:
            mark = "no"
        print(f"{mark:<6} {decision['path']}")

    result = filter_relevant(
        files,
        task,
        call_llm=request,
        model=model,
        api_key=api_key,
        base_url=base_url,
        on_decision=on_decision,
    )
    if rejection:
        raise RuntimeError(rejection)
    return patchling, api_key, base_url, result


def apply_diff(patchling, task: str, relevant: dict[str, str], diff_model: str, api_key: str, base_url: str) -> None:
    kept = list(relevant)
    if not kept:
        print("filter kept nothing; skipping generate_diff")
        return
    print(f"\ngenerate_diff on {len(kept)} file(s): {', '.join(kept)}")
    diff = patchling.generate_diff(
        patchling.build_environment(relevant),
        task,
        model=diff_model,
        api_key=api_key,
        base_url=base_url,
    )
    print(diff or "(empty diff)")
    print("\nsmartapply on the same kept map")
    updated = patchling.smartapply(diff, relevant, model=diff_model, api_key=api_key, base_url=base_url)
    changed = []
    for path in list(dict.fromkeys([*relevant.keys(), *updated.keys()])):
        if updated.get(path) != relevant.get(path):
            changed.append(path)
    print(f"changed: {', '.join(changed)}" if changed else "smartapply produced no change")


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    corpus = load_corpus()
    if args.check:
        return cmd_check(corpus)
    if args.list:
        return cmd_list(corpus)
    if args.score:
        errors = validate_corpus(corpus)
        if errors:
            for error in errors:
                print(f"error: {error}", file=sys.stderr)
            return 1
        payload = json.loads(Path(args.score).read_text(encoding="utf-8"))
        for grade in score_run(payload, corpus):
            precision = grade["precision"] * 100
            recall = grade["recall"] * 100
            print(
                f"{grade['project']}/{grade['task']}  precision {precision:.1f}%  recall {recall:.1f}%  "
                f"tp {grade['tp']} fp {grade['fp']} fn {grade['fn']} tn {grade['tn']}"
            )
        return 0
    if not args.project or not args.task:
        print("error: pass --project and --task, or --check / --list", file=sys.stderr)
        return 1
    errors = validate_corpus(corpus)
    if errors:
        for error in errors:
            print(f"error: {error}", file=sys.stderr)
        return 1
    try:
        project, files = load_project(args.project, corpus)
    except KeyError as err:
        print(f"error: {err}", file=sys.stderr)
        return 1
    task = next((item for item in project["tasks"] if item["id"] == args.task), None)
    if task is None:
        print(f"error: {args.project} has no task {args.task}", file=sys.stderr)
        return 1

    if task.get("filterOnly") and args.apply:
        print(f"error: {task['filterOnly']} Remove --apply to score this task.", file=sys.stderr)
        return 2
    paths = list(files)
    print(f"{project['name']} / {task['id']}")
    if task.get("filterOnly"):
        print(task["filterOnly"])
    print(f"{len(paths)} files. Hand-labeled relevant: {', '.join(task['relevant'])}")
    if args.dry_run:
        first = paths[0]
        print(f"\n--- prompt for {first} ---\n")
        print(build_prompt(first, files[first], task["task"], model=args.model))
        print(f"\n(dry run: {len(paths)} prompts would be sent, one per file)")
        return 0

    live = live_filter(files, task["task"], args.model)
    if live is None:
        return 2
    patchling, api_key, base_url, result = live
    kept = list(result["relevant"])
    print(f"\nkept {len(kept)} / {len(paths)}")
    uncertain = result["failed_open"]
    if uncertain:
        print(f'Kept {uncertain} uncertain file(s). Review each "keep?" decision.', file=sys.stderr)
    if args.out:
        payload = {"project": project["id"], "task": task["id"], "decisions": result["decisions"]}
        report_path(args.out).write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        print(f"wrote {args.out}")
    if uncertain == len(paths):
        raise RuntimeError("All answers were uncertain. Check the endpoint and filter model before generating a diff.")
    if args.apply:
        apply_diff(patchling, task["task"], result["relevant"], args.diff_model or args.model, api_key, base_url)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        sys.exit(f"error: {exc}")
