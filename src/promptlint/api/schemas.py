"""Pydantic request/response models for the PromptLint API.

These live only at the API boundary — the core engine stays Pydantic-free.
"""

from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class AnalyzeRequest(BaseModel):
    prompt: str = Field(..., min_length=1, description="Raw prompt text to analyze.")


class SpanModel(BaseModel):
    start: int
    end: int


class IssueModel(BaseModel):
    rule_id: str
    severity: str
    category: str
    message: str
    recommendation: str
    span: Optional[SpanModel] = None
    matched_text: Optional[str] = None


class AnalyzeResponse(BaseModel):
    prompt: str
    score: int
    category_scores: dict[str, int]
    issues: list[IssueModel]
    recommendations: list[str]
    severity_distribution: dict[str, int]


class RuleModel(BaseModel):
    id: str
    severity: str
    category: str
    description: str


class FixRequest(BaseModel):
    prompt: str = Field(..., min_length=1)


class FixResponse(BaseModel):
    original: str
    improved: str
    applied: list[str]
    score_before: int
    score_after: int
