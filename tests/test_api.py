import pytest

pytest.importorskip("fastapi")
from fastapi.testclient import TestClient  # noqa: E402

from promptlint.api import app  # noqa: E402

client = TestClient(app)


def test_health():
    assert client.get("/health").json() == {"status": "ok"}


def test_analyze_endpoint():
    r = client.post("/api/analyze", json={"prompt": "Write a blog post about cats."})
    assert r.status_code == 200
    body = r.json()
    assert set(body) >= {"score", "issues", "recommendations", "category_scores"}
    assert any(i["rule_id"] == "WEAK_CONSTRAINTS" for i in body["issues"])


def test_analyze_rejects_empty():
    assert client.post("/api/analyze", json={"prompt": ""}).status_code == 422


def test_rules_endpoint():
    r = client.get("/api/rules")
    assert r.status_code == 200
    assert len(r.json()) >= 8


def test_fix_improves_score():
    r = client.post("/api/fix", json={"prompt": "Write a blog post about cats."})
    assert r.status_code == 200
    body = r.json()
    assert body["score_after"] >= body["score_before"]
    assert body["improved"] != body["original"]
    assert body["applied"]
