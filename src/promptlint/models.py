"""Core data models for PromptLint.

Pure-stdlib dataclasses so the engine stays dependency-free. The API layer
(FastAPI/Pydantic) wraps these, but the analysis core never imports a web
framework.
"""

from __future__ import annotations

from dataclasses import dataclass, field, asdict
from enum import Enum
from typing import Any, Optional


class Severity(str, Enum):
    """Ordered severity levels. Higher ordinal == more serious."""

    INFO = "INFO"
    WARNING = "WARNING"
    ERROR = "ERROR"
    CRITICAL = "CRITICAL"

    @property
    def weight(self) -> int:
        """Score penalty weight applied per issue of this severity.

        Weights are deliberately steep so that a single serious issue moves
        the score meaningfully rather than being diluted. See
        :mod:`promptlint.scoring` for how the overall score is capped.
        """
        return {"INFO": 2, "WARNING": 8, "ERROR": 18, "CRITICAL": 35}[self.value]

    @property
    def blocking(self) -> bool:
        """True for severities that should fail CI (ERROR and CRITICAL)."""
        return self in (Severity.ERROR, Severity.CRITICAL)


class Category(str, Enum):
    """The six scoring categories every rule maps into."""

    CLARITY = "clarity"
    CONTEXT = "context"
    CONSTRAINTS = "constraints"
    STRUCTURE = "structure"
    SAFETY = "safety"
    RELIABILITY = "reliability"


@dataclass
class Span:
    """Character offsets into the original prompt, for inline highlighting."""

    start: int
    end: int

    def text(self, source: str) -> str:
        return source[self.start : self.end]


@dataclass
class Issue:
    """A single rule violation."""

    rule_id: str
    severity: Severity
    category: Category
    message: str
    recommendation: str
    span: Optional[Span] = None
    matched_text: Optional[str] = None

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["severity"] = self.severity.value
        d["category"] = self.category.value
        return d


@dataclass
class ParsedPrompt:
    """Structured representation produced by the parser."""

    raw: str
    instructions: list[str] = field(default_factory=list)
    constraints: list[str] = field(default_factory=list)
    objectives: list[str] = field(default_factory=list)
    output_requirements: list[str] = field(default_factory=list)
    role: Optional[str] = None
    sections: list[str] = field(default_factory=list)

    @property
    def word_count(self) -> int:
        return len(self.raw.split())


@dataclass
class CategoryScore:
    category: Category
    score: int  # 0-100

    def to_dict(self) -> dict[str, Any]:
        return {"category": self.category.value, "score": self.score}


@dataclass
class AnalysisResult:
    prompt: str
    overall_score: int
    category_scores: list[CategoryScore]
    issues: list[Issue]

    @property
    def recommendations(self) -> list[str]:
        # Deduplicate while preserving order.
        seen: set[str] = set()
        out: list[str] = []
        for issue in self.issues:
            if issue.recommendation not in seen:
                seen.add(issue.recommendation)
                out.append(issue.recommendation)
        return out

    def to_dict(self) -> dict[str, Any]:
        return {
            "prompt": self.prompt,
            "score": self.overall_score,
            "category_scores": {cs.category.value: cs.score for cs in self.category_scores},
            "issues": [i.to_dict() for i in self.issues],
            "recommendations": self.recommendations,
            "severity_distribution": self.severity_distribution(),
        }

    def severity_distribution(self) -> dict[str, int]:
        dist = {s.value: 0 for s in Severity}
        for issue in self.issues:
            dist[issue.severity.value] += 1
        return dist
