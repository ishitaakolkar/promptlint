"""Deterministic scoring engine.

Two numbers come out of here, and the design goal of both is *discrimination*:
a bad prompt must score visibly lower than a good one.

* **Category scores** — each of the six categories starts at 100 and is
  penalised by the weighted severity of the issues that map to it.
* **Overall score** — starts at 100, penalised by the weighted severity of
  *every* issue, then **capped** by the most serious issue present. A prompt
  carrying a CRITICAL safety flag can never score above ``CRITICAL_CAP``; one
  carrying an ERROR can never exceed ``ERROR_CAP``.

The cap is what makes the headline number trustworthy: averaging penalties
across six categories (the previous design) let a jailbreak attempt score in
the 90s because five untouched categories drowned out the one that mattered.

Fully deterministic — the same prompt always yields the same score.
"""

from __future__ import annotations

from .models import AnalysisResult, Category, CategoryScore, Issue, Severity

# A prompt can never score above this ceiling if it carries an issue of the
# given severity. Ordered most-serious first.
SEVERITY_CAPS: list[tuple[Severity, int]] = [
    (Severity.CRITICAL, 40),
    (Severity.ERROR, 70),
]


def _clamp(value: int) -> int:
    return max(0, min(100, value))


def score(prompt: str, issues: list[Issue]) -> AnalysisResult:
    penalties: dict[Category, int] = {c: 0 for c in Category}
    total_penalty = 0
    for issue in issues:
        penalties[issue.category] += issue.severity.weight
        total_penalty += issue.severity.weight

    category_scores = [
        CategoryScore(category=c, score=_clamp(100 - penalties[c])) for c in Category
    ]

    overall = _clamp(100 - total_penalty)

    # Gate: the most serious issue present caps the overall score so a single
    # critical/error can't be averaged away.
    present = {issue.severity for issue in issues}
    for severity, cap in SEVERITY_CAPS:
        if severity in present:
            overall = min(overall, cap)
            break

    return AnalysisResult(
        prompt=prompt,
        overall_score=overall,
        category_scores=category_scores,
        issues=issues,
    )
