"""The frontend's host: allowed browser origins and the keep-awake ping."""
import asyncio
import re

import httpx
import pytest

from app.config import settings
from app.core import keepalive


@pytest.mark.parametrize(
    ("origin", "allowed"),
    [
        ("https://all-in-one-converter.onrender.com", True),
        ("https://all-in-one-converter-x1y2.onrender.com", True),
        ("https://all-in-one-converter.devprithwiraj.in", True),
        ("https://someone-else.onrender.com", False),
        ("https://all-in-one-converters.onrender.com", False),
        ("https://all-in-one-converter.onrender.com.evil.com", False),
        ("http://all-in-one-converter.onrender.com", False),
    ],
)
def test_allowed_origins_in_production(monkeypatch, origin, allowed):
    monkeypatch.setattr(settings, "environment", "production")
    assert bool(re.fullmatch(settings.cors_origin_regex, origin)) is allowed


def test_ping_runs_only_in_production_and_can_be_turned_off(monkeypatch):
    monkeypatch.setattr(settings, "frontend_keepalive_minutes", 10)
    monkeypatch.setattr(settings, "environment", "development")
    assert not keepalive.enabled()
    monkeypatch.setattr(settings, "environment", "production")
    assert keepalive.enabled()
    monkeypatch.setattr(settings, "frontend_keepalive_minutes", 0)
    assert not keepalive.enabled()


REAL_CLIENT = httpx.AsyncClient


def _mock_frontend(monkeypatch, handler):
    monkeypatch.setattr(
        keepalive.httpx, "AsyncClient",
        lambda **kw: REAL_CLIENT(transport=httpx.MockTransport(handler), **kw),
    )
    monkeypatch.setattr(settings, "app_url", "https://site.example/")


def test_ping_requests_the_health_page(monkeypatch):
    seen = []

    def handler(request):
        seen.append(str(request.url))
        return httpx.Response(200, json={"status": "ok"})

    _mock_frontend(monkeypatch, handler)
    assert asyncio.run(keepalive.ping()) is None
    assert seen == ["https://site.example/healthz"]


def test_ping_reports_failures_instead_of_raising(monkeypatch):
    _mock_frontend(monkeypatch, lambda request: httpx.Response(503))
    assert asyncio.run(keepalive.ping()) == "HTTP 503"

    def offline(request):
        raise httpx.ConnectError("down", request=request)

    _mock_frontend(monkeypatch, offline)
    assert asyncio.run(keepalive.ping()) == "ConnectError"


def test_loop_keeps_going_and_logs_only_changes(monkeypatch, caplog):
    results = iter(["HTTP 503", "HTTP 503", RuntimeError("odd"), None, None])
    waits = []

    async def fake_ping():
        r = next(results, StopIteration)
        if r is StopIteration:
            raise asyncio.CancelledError
        if isinstance(r, Exception):
            raise r
        return r

    async def no_sleep(seconds):
        waits.append(seconds)

    monkeypatch.setattr(settings, "frontend_keepalive_minutes", 10)
    monkeypatch.setattr(keepalive, "ping", fake_ping)
    monkeypatch.setattr(keepalive.asyncio, "sleep", no_sleep)
    with caplog.at_level("INFO", logger="aio.keepalive"), pytest.raises(asyncio.CancelledError):
        asyncio.run(keepalive.keepalive_loop())
    assert set(waits) == {600}
    assert [r.getMessage() for r in caplog.records] == [
        "frontend keep-awake ping failed: HTTP 503",
        "frontend keep-awake ping failed: RuntimeError",
        "frontend is answering again",
    ]
