"""Golden-corpus parity test.

Asserts the Python engine against fixtures/corpus.json. The TypeScript engine
(extension/src/test/corpus.test.ts) asserts against the *same* file, so the two
implementations cannot silently drift apart.
"""

import json
from pathlib import Path

import pytest

from promptlint import analyze

_CORPUS = json.loads(
    (Path(__file__).resolve().parents[1] / "fixtures" / "corpus.json").read_text(
        encoding="utf-8"
    )
)["cases"]


@pytest.mark.parametrize("case", _CORPUS, ids=lambda c: c["prompt"][:40])
def test_corpus_case(case):
    result = analyze(case["prompt"])
    assert result.overall_score == case["overall_score"]
    assert sorted({i.rule_id for i in result.issues}) == case["rule_ids"]
    assert result.severity_distribution() == case["severity_distribution"]
