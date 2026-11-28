from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_root():
    res = client.get("/")
    assert res.status_code == 200
    assert res.json()["name"] == "All in one converter API"


def test_health():
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert "capabilities" in body


# ── Database heartbeat (keeps a Free-plan Supabase project from pausing) ──
import pytest  # noqa: E402

from app.core import supa  # noqa: E402
from app.routers import health as health_router  # noqa: E402


@pytest.fixture(autouse=True)
def _fresh_heartbeat_cache():
    health_router._db_cache.update(ts=0.0, result=None)


def test_db_heartbeat_writes_and_caches(monkeypatch):
    calls = []

    async def heartbeat():
        calls.append(1)
        return "write"

    monkeypatch.setattr(supa, "is_configured", lambda: True)
    monkeypatch.setattr(supa, "heartbeat", heartbeat)
    first = client.get("/api/health/db")
    assert first.status_code == 200
    assert first.json() == {"status": "ok", "query": "write", "cached": False}
    # A second hit within the minute is served from cache — no extra query.
    assert client.get("/api/health/db").json()["cached"] is True
    assert len(calls) == 1


def test_db_heartbeat_reports_failure(monkeypatch):
    async def heartbeat():
        raise RuntimeError("supabase unreachable")

    monkeypatch.setattr(supa, "is_configured", lambda: True)
    monkeypatch.setattr(supa, "heartbeat", heartbeat)
    res = client.get("/api/health/db")
    assert res.status_code == 503
    assert res.json()["status"] == "error"


def test_db_heartbeat_without_supabase(monkeypatch):
    monkeypatch.setattr(supa, "is_configured", lambda: False)
    res = client.get("/api/health/db")
    assert res.status_code == 503
    assert res.json()["status"] == "not_configured"


def test_health_answers_head_requests():
    # Uptime monitors such as UptimeRobot check with HEAD by default.
    for path in ("/api/health", "/health", "/"):
        res = client.head(path)
        assert res.status_code == 200, path
        assert res.content == b""
