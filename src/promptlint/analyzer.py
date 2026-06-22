"""Top-level orchestration: parse -> run rules -> score."""

from __future__ import annotations

from .models import AnalysisResult, Issue
from .parser import parse
from .rules import all_rules
from .scoring import score


def analyze(prompt: str) -> AnalysisResult:
    """Run the full deterministic analysis pipeline on a raw prompt."""
    parsed = parse(prompt)

    issues: list[Issue] = []
    for rule in all_rules():
        issues.extend(rule.check(parsed))

    # Stable ordering: by source position, then severity, then rule id.
    issues.sort(
        key=lambda i: (
            i.span.start if i.span else 1_000_000,
            -i.severity.weight,
            i.rule_id,
        )
    )
    return score(prompt, issues)
