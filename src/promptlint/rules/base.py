"""Rule base class and registry."""

from __future__ import annotations

from typing import Callable, Iterable

from ..models import Category, Issue, ParsedPrompt, Severity


class Rule:
    """A static-analysis rule.

    Subclasses set the class attributes and implement ``check``, yielding zero
    or more :class:`Issue` objects.
    """

    id: str = ""
    severity: Severity = Severity.WARNING
    category: Category = Category.CLARITY
    description: str = ""

    def check(self, parsed: ParsedPrompt) -> Iterable[Issue]:  # pragma: no cover
        raise NotImplementedError

    # Convenience builder so subclasses don't repeat rule_id/severity/category.
    def issue(
        self,
        message: str,
        recommendation: str,
        matched_text: str | None = None,
        span=None,
    ) -> Issue:
        return Issue(
            rule_id=self.id,
            severity=self.severity,
            category=self.category,
            message=message,
            recommendation=recommendation,
            matched_text=matched_text,
            span=span,
        )


_REGISTRY: list[type[Rule]] = []


def register(cls: type[Rule]) -> type[Rule]:
    """Class decorator to register a rule."""
    if not cls.id:
        raise ValueError(f"{cls.__name__} must define an id")
    if any(c.id == cls.id for c in _REGISTRY):
        raise ValueError(f"duplicate rule id: {cls.id}")
    _REGISTRY.append(cls)
    return cls


def all_rules() -> list[Rule]:
    return [cls() for cls in _REGISTRY]


def rule_catalog() -> list[dict]:
    """Metadata for every registered rule (powers GET /api/rules)."""
    return [
        {
            "id": cls.id,
            "severity": cls.severity.value,
            "category": cls.category.value,
            "description": cls.description,
        }
        for cls in _REGISTRY
    ]
