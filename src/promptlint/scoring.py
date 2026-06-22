"""Deterministic scoring engine.

Each category starts at 100 and is penalised by the weighted severity of the
issues that map to it. The overall score is the mean of the six category
scores. Fully deterministic — same prompt always yields the same score.
"""

from __future__ import annotations

from .models import AnalysisResult, Category, CategoryScore, Issue


def _clamp(value: int) -> int:
    return max(0, min(100, value))


def score(prompt: str, issues: list[Issue]) -> AnalysisResult:
    penalties: dict[Category, int] = {c: 0 for c in Category}
    for issue in issues:
        penalties[issue.category] += issue.severity.weight

    category_scores = [
        CategoryScore(category=c, score=_clamp(100 - penalties[c])) for c in Category
    ]
    overall = round(sum(cs.score for cs in category_scores) / len(category_scores))

    return AnalysisResult(
        prompt=prompt,
        overall_score=overall,
        category_scores=category_scores,
        issues=issues,
    )
