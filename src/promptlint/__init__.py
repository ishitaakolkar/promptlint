"""PromptLint — static analysis for LLM prompts."""

from .analyzer import analyze
from .models import (
    AnalysisResult,
    Category,
    CategoryScore,
    Issue,
    ParsedPrompt,
    Severity,
    Span,
)
from .parser import parse
from .rules import all_rules, rule_catalog

__version__ = "0.1.0"

__all__ = [
    "analyze",
    "parse",
    "all_rules",
    "rule_catalog",
    "AnalysisResult",
    "Category",
    "CategoryScore",
    "Issue",
    "ParsedPrompt",
    "Severity",
    "Span",
]
