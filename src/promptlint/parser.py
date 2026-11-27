"""Prompt parser: raw text -> ParsedPrompt structured representation.

Heuristic and deterministic. We do not call an LLM here — the parser must be
fast and reproducible. It classifies sentences/lines into the buckets that
downstream rules reason about.
"""

from __future__ import annotations

import re

from .models import ParsedPrompt

# Lines that look like list items or imperative sentences are candidate
# instructions. We split on sentence boundaries and newlines.
_SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+|\n+")
_LIST_MARKER = re.compile(r"^\s*(?:[-*•]|\d+[.)])\s+")

_ROLE_PATTERNS = [
    re.compile(r"you are (?:an?\s+)?([^.\n]{3,60})", re.IGNORECASE),
    re.compile(r"act as (?:an?\s+)?([^.\n]{3,60})", re.IGNORECASE),
    re.compile(r"as an? ([^,.\n]{3,60})[,.]", re.IGNORECASE),
]

# Phrases like "as a result," match the loose "as a ___," role pattern but name
# no persona. If the captured phrase starts with one of these, it is not a role.
_ROLE_STOPWORDS = frozenset(
    {
        "result",
        "matter",
        "rule",
        "consequence",
        "example",
        "reminder",
        "follows",
        "shown",
        "mentioned",
        "described",
        "noted",
        "always",
        "usual",
        "whole",
        "group",
        "team",
        "part",
        "side",
        "bonus",
    }
)

_CONSTRAINT_KEYWORDS = (
    "must",
    "should",
    "do not",
    "don't",
    "never",
    "only",
    "at most",
    "at least",
    "no more than",
    "limit",
    "maximum",
    "minimum",
    "within",
    "exactly",
)

_OUTPUT_KEYWORDS = (
    "json",
    "markdown",
    "table",
    "csv",
    "xml",
    "yaml",
    "bullet",
    "list",
    "format",
    "schema",
    "respond with",
    "return",
    "output",
)

_OBJECTIVE_KEYWORDS = (
    "goal",
    "objective",
    "your task",
    "the task is",
    "in order to",
    "so that",
    "summarize",
    "generate",
    "write",
    "create",
    "analyze",
    "classify",
    "extract",
    "translate",
    "explain",
    "describe",
    "compare",
    "draft",
    "compose",
    "review",
    "rewrite",
    "evaluate",
    "identify",
)

_IMPERATIVE_START = re.compile(
    r"^(write|create|generate|summarize|analyze|explain|list|"
    r"provide|make|build|describe|translate|classify|extract|compare|"
    r"give|produce|draft|review|find|identify|ensure|use|format|return)\b",
    re.IGNORECASE,
)


def _segments(raw: str) -> list[str]:
    parts: list[str] = []
    for chunk in _SENTENCE_SPLIT.split(raw):
        cleaned = _LIST_MARKER.sub("", chunk).strip()
        if cleaned:
            parts.append(cleaned)
    return parts


def parse(raw: str) -> ParsedPrompt:
    parsed = ParsedPrompt(raw=raw)

    # Sections = non-empty lines (used for structure rules).
    parsed.sections = [ln.strip() for ln in raw.splitlines() if ln.strip()]

    for pat in _ROLE_PATTERNS:
        m = pat.search(raw)
        if m:
            candidate = m.group(1).strip()
            first_word = candidate.lower().split()[0] if candidate.split() else ""
            if first_word in _ROLE_STOPWORDS:
                continue
            parsed.role = candidate
            break

    for seg in _segments(raw):
        low = seg.lower()
        is_instruction = bool(_IMPERATIVE_START.match(seg)) or seg.endswith(":")

        if any(k in low for k in _CONSTRAINT_KEYWORDS):
            parsed.constraints.append(seg)
        if any(k in low for k in _OUTPUT_KEYWORDS):
            parsed.output_requirements.append(seg)
        if any(k in low for k in _OBJECTIVE_KEYWORDS):
            parsed.objectives.append(seg)
        if is_instruction:
            parsed.instructions.append(seg)

    return parsed
