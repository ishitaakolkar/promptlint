"""Minimal CLI: `promptlint "your prompt"` or pipe via stdin."""

from __future__ import annotations

import argparse
import json
import sys

from .analyzer import analyze


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="promptlint", description="Lint an LLM prompt.")
    parser.add_argument("prompt", nargs="?", help="Prompt text (or pipe via stdin).")
    parser.add_argument("--json", action="store_true", help="Emit JSON instead of text.")
    args = parser.parse_args(argv)

    text = args.prompt if args.prompt is not None else sys.stdin.read()
    if not text.strip():
        parser.error("no prompt provided")

    result = analyze(text)

    # Non-zero exit if any ERROR/CRITICAL, so the same CI signal is available
    # whether the caller reads text or JSON.
    exit_code = 1 if any(i.severity.blocking for i in result.issues) else 0

    if args.json:
        print(json.dumps(result.to_dict(), indent=2))
        return exit_code

    print(f"Overall score: {result.overall_score}/100")
    for cs in result.category_scores:
        print(f"  {cs.category.value:<12} {cs.score}")
    print()
    if not result.issues:
        print("No issues found.")
    for issue in result.issues:
        print(f"[{issue.severity.value}] {issue.rule_id}: {issue.message}")
        print(f"    -> {issue.recommendation}")
    return exit_code


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
