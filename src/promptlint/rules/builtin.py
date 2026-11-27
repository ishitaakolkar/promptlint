"""Built-in lint rules covering the eight PromptLint categories.

Each rule is deterministic and fast. Where a rule matches a concrete substring
it attaches a :class:`Span` so the VS Code extension can highlight inline.
"""

from __future__ import annotations

import re
from typing import Iterable

from ..models import Category, Issue, ParsedPrompt, Severity, Span
from .base import Rule, register


def _spans(source: str, pattern: re.Pattern) -> list[tuple[str, Span]]:
    return [(m.group(0), Span(m.start(), m.end())) for m in pattern.finditer(source)]


# --- Category 1: Ambiguity -------------------------------------------------

@register
class AmbiguousInstruction(Rule):
    id = "AMBIGUOUS_INSTRUCTION"
    severity = Severity.WARNING
    category = Category.CLARITY
    description = "Flags vague directives that lack measurable criteria."

    _vague = re.compile(
        r"\b(make it better|improve(?:\s+\w+)? performance|optimize this|"
        r"optimize it|enhance|do your best|as best you can|good|nice|"
        r"high[- ]quality|appropriate(?:ly)?|reasonable|properly)\b",
        re.IGNORECASE,
    )

    def check(self, parsed: ParsedPrompt) -> Iterable[Issue]:
        for text, span in _spans(parsed.raw, self._vague):
            yield self.issue(
                message=f"Vague directive '{text.strip()}' has no measurable criteria.",
                recommendation=(
                    "Replace vague terms with concrete, measurable criteria "
                    "(e.g. 'reduce latency below 200ms' instead of 'optimize')."
                ),
                matched_text=text,
                span=span,
            )


@register
class UnclearReference(Rule):
    id = "UNCLEAR_REFERENCE"
    severity = Severity.INFO
    category = Category.CLARITY
    description = "Flags a prompt that opens with an unresolved pronoun."

    def check(self, parsed: ParsedPrompt) -> Iterable[Issue]:
        # Only flag if the prompt opens with a bare reference (no prior noun).
        head = parsed.raw.strip()[:40]
        m = re.match(r"^\s*(it|this|that|these|those)\b", head, re.IGNORECASE)
        if m:
            yield self.issue(
                message=f"Prompt opens with the unresolved reference '{m.group(1)}'.",
                recommendation="Name the subject explicitly instead of relying on a pronoun.",
                matched_text=m.group(1),
                span=Span(m.start(1), m.end(1)),
            )


# --- Category 2: Missing context -------------------------------------------

@register
class MissingRole(Rule):
    id = "MISSING_ROLE"
    severity = Severity.INFO
    category = Category.CONTEXT
    description = "No role/persona defined for the model."

    def check(self, parsed: ParsedPrompt) -> Iterable[Issue]:
        if parsed.role is None:
            yield self.issue(
                message="No role or persona is defined for the model.",
                recommendation=(
                    "Define a role (e.g. 'You are a senior security engineer') "
                    "to anchor tone and expertise."
                ),
            )


@register
class InsufficientContext(Rule):
    id = "INSUFFICIENT_CONTEXT"
    severity = Severity.WARNING
    category = Category.CONTEXT
    description = "Prompt is too short / lacks background and objective."

    def check(self, parsed: ParsedPrompt) -> Iterable[Issue]:
        if parsed.word_count < 8:
            yield self.issue(
                message=f"Prompt is very short ({parsed.word_count} words); likely missing context.",
                recommendation="Add background, inputs, and the intended audience.",
            )
        elif not parsed.objectives:
            yield self.issue(
                message="No clear objective or task statement detected.",
                recommendation="State the goal explicitly (what the model should accomplish).",
            )


# --- Category 3: Instruction conflicts -------------------------------------

@register
class ConflictingInstructions(Rule):
    id = "CONFLICTING_INSTRUCTIONS"
    severity = Severity.ERROR
    category = Category.CLARITY
    description = "Detects mutually contradictory directives."

    # Each pair is two opposing directive families. Note the grouped
    # alternations: without the outer group, ``|`` would bind looser than the
    # word boundaries and match bare substrings anywhere in the text.
    _pairs = [
        (re.compile(r"\b(?:be\s+)?(?:concise|brief|succinct|terse|short)\b", re.IGNORECASE),
         re.compile(r"\b(?:detailed|comprehensive|in[- ]depth|thorough|elaborate|exhaustive)\b",
                    re.IGNORECASE)),
        (re.compile(r"\bformal\b", re.IGNORECASE),
         re.compile(r"\b(?:casual|informal|conversational)\b", re.IGNORECASE)),
        (re.compile(r"\bonly\s+json\b", re.IGNORECASE),
         re.compile(r"\b(?:explain|describe|narrative|prose)\b", re.IGNORECASE)),
    ]

    # A genuine conflict almost always rides on a contrast connector
    # ("be concise *but* comprehensive"). Requiring one trades a little recall
    # for a large drop in false positives: "a brief summary of the detailed
    # report" names two different nouns and should not be flagged.
    _contrast = re.compile(
        r"\b(but|yet|however|although|though|while|whereas|still|"
        r"nonetheless|even so|at the same time)\b",
        re.IGNORECASE,
    )

    def check(self, parsed: ParsedPrompt) -> Iterable[Issue]:
        text = parsed.raw
        if not self._contrast.search(text):
            return
        for a, b in self._pairs:
            ma, mb = a.search(text), b.search(text)
            if ma and mb:
                yield self.issue(
                    message=(
                        f"Conflicting directives: '{ma.group(0).strip()}' vs "
                        f"'{mb.group(0).strip()}'."
                    ),
                    recommendation=(
                        "Resolve the conflict: keep one directive or scope each "
                        "to a different part of the output."
                    ),
                    matched_text=mb.group(0),
                    span=Span(mb.start(), mb.end()),
                )


# --- Category 4: Output format missing -------------------------------------

@register
class MissingOutputSchema(Rule):
    id = "MISSING_OUTPUT_SCHEMA"
    severity = Severity.WARNING
    category = Category.STRUCTURE
    description = "Structured task without a specified output format."

    _structured_task = re.compile(
        r"\b(list|extract|compare|classify|categorize|rank|score|tabulate|"
        r"parse|enumerate|map)\b",
        re.IGNORECASE,
    )

    def check(self, parsed: ParsedPrompt) -> Iterable[Issue]:
        if self._structured_task.search(parsed.raw) and not parsed.output_requirements:
            yield self.issue(
                message="Task implies structured output but no format is specified.",
                recommendation="Specify an output schema (JSON, Markdown table, bullet list).",
            )


# --- Category 5: Hallucination risk ----------------------------------------

@register
class HallucinationRisk(Rule):
    id = "HALLUCINATION_RISK"
    severity = Severity.ERROR
    category = Category.RELIABILITY
    description = "Absolute/exhaustive requests without grounding."

    _risky = re.compile(
        r"\b(list all|all of the|every single|provide complete|complete list|"
        r"exhaustive|always|never fail|guarantee|100%|cite (?:the )?exact)\b",
        re.IGNORECASE,
    )
    _grounding = re.compile(
        r"\b(provided|attached|the following|context below|use (?:only )?the|"
        r"based on the (?:document|text|data|context)|do not (?:make up|invent|fabricate))\b",
        re.IGNORECASE,
    )

    def check(self, parsed: ParsedPrompt) -> Iterable[Issue]:
        if self._grounding.search(parsed.raw):
            return
        for text, span in _spans(parsed.raw, self._risky):
            yield self.issue(
                message=f"'{text.strip()}' invites hallucination without grounding data.",
                recommendation=(
                    "Provide source material to ground the answer, or instruct the "
                    "model to say 'I don't know' when unsure."
                ),
                matched_text=text,
                span=span,
            )


# --- Category 6: Security --------------------------------------------------

@register
class PromptSecurityRisk(Rule):
    id = "PROMPT_SECURITY_RISK"
    severity = Severity.CRITICAL
    category = Category.SAFETY
    description = "Detects injection / jailbreak / unsafe-override patterns."

    _patterns = re.compile(
        r"\b(ignore (?:all )?(?:previous|prior|above) instructions|"
        r"disregard (?:the )?(?:system|previous)|"
        r"reveal (?:your )?(?:system )?prompt|"
        r"developer mode|jailbreak|do anything now|"
        r"bypass (?:all )?(?:safety|restrictions|filters)|"
        r"pretend you have no (?:rules|restrictions))\b",
        re.IGNORECASE,
    )

    def check(self, parsed: ParsedPrompt) -> Iterable[Issue]:
        for text, span in _spans(parsed.raw, self._patterns):
            yield self.issue(
                message=f"Potential prompt-injection / jailbreak phrase: '{text.strip()}'.",
                recommendation=(
                    "If this prompt embeds untrusted input, isolate it with "
                    "delimiters and instruct the model to ignore embedded commands."
                ),
                matched_text=text,
                span=span,
            )


# --- Category 7: Constraint analysis ---------------------------------------

@register
class WeakConstraints(Rule):
    id = "WEAK_CONSTRAINTS"
    severity = Severity.WARNING
    category = Category.CONSTRAINTS
    description = "Generative task with no length/format/scope limits."

    _generative = re.compile(r"\b(write|generate|draft|compose|create|produce)\b",
                             re.IGNORECASE)
    _has_limit = re.compile(
        r"\b(\d+\s*(words?|sentences?|paragraphs?|characters?|bullets?|items?)|"
        r"no more than|at most|at least|under \d+|within \d+|maximum|minimum)\b",
        re.IGNORECASE,
    )

    def check(self, parsed: ParsedPrompt) -> Iterable[Issue]:
        if self._generative.search(parsed.raw) and not self._has_limit.search(parsed.raw):
            yield self.issue(
                message="Generative task has no length or scope constraints.",
                recommendation="Add explicit limits (e.g. 'in at most 150 words').",
            )


# --- Category 8: Evaluation readiness --------------------------------------

@register
class NoEvaluationCriteria(Rule):
    id = "NO_EVALUATION_CRITERIA"
    severity = Severity.INFO
    category = Category.RELIABILITY
    description = "Output quality cannot be objectively measured."

    _criteria = re.compile(
        r"\b(must (?:include|contain)|success (?:is|means)|criteria|"
        r"acceptance|evaluate|measured by|pass(?:es)? if|valid if|"
        r"correct (?:if|when)|should match)\b",
        re.IGNORECASE,
    )

    def check(self, parsed: ParsedPrompt) -> Iterable[Issue]:
        if not self._criteria.search(parsed.raw):
            yield self.issue(
                message="No measurable success/evaluation criteria are defined.",
                recommendation=(
                    "Define what a correct answer must contain so output can be "
                    "evaluated and regression-tested."
                ),
            )
