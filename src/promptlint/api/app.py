"""FastAPI service exposing the PromptLint engine.

Endpoints:
    POST /api/analyze  -> full analysis report
    GET  /api/rules    -> catalog of available lint rules
    POST /api/fix      -> deterministic improved-prompt suggestion
"""

from __future__ import annotations

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from ..analyzer import analyze as analyze_prompt
from ..fix import suggest_fix
from ..rules import rule_catalog
from .schemas import (
    AnalyzeRequest,
    AnalyzeResponse,
    FixRequest,
    FixResponse,
    RuleModel,
)

app = FastAPI(
    title="PromptLint API",
    version="0.1.0",
    description="Static analysis for LLM prompts.",
)

# CORS so a browser-based client (e.g. the planned web playground) can call the
# API. Origins are read from PROMPTLINT_CORS_ORIGINS (comma-separated); defaults
# to "*" for local development. Lock this down in production.
_origins = [
    o.strip()
    for o in os.getenv("PROMPTLINT_CORS_ORIGINS", "*").split(",")
    if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins or ["*"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/analyze", response_model=AnalyzeResponse)
def analyze(req: AnalyzeRequest) -> AnalyzeResponse:
    result = analyze_prompt(req.prompt)
    return AnalyzeResponse(**result.to_dict())


@app.get("/api/rules", response_model=list[RuleModel])
def rules() -> list[RuleModel]:
    return [RuleModel(**r) for r in rule_catalog()]


@app.post("/api/fix", response_model=FixResponse)
def fix(req: FixRequest) -> FixResponse:
    improved, applied, before, after = suggest_fix(req.prompt)
    return FixResponse(
        original=req.prompt,
        improved=improved,
        applied=applied,
        score_before=before.overall_score,
        score_after=after.overall_score,
    )
