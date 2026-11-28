"""Supabase key handling: legacy service_role JWTs vs new sb_secret_ keys."""
import asyncio

import httpx
import pytest

from app.config import settings
from app.core import supa

LEGACY = "eyJhbGciOiJIUzI1NiJ9.legacy.signature"
SECRET = "sb_secret_test123"


@pytest.fixture
def keys(monkeypatch):
    def use(secret=None, legacy=None):
        monkeypatch.setattr(settings, "supabase_url", "https://proj.supabase.co")
        monkeypatch.setattr(settings, "supabase_secret_key", secret)
        monkeypatch.setattr(settings, "supabase_service_role_key", legacy)

    return use


@pytest.fixture
def captured(monkeypatch):
    """Route supa's httpx calls to a mock transport and record each request."""
    requests: list[httpx.Request] = []
    real_client = httpx.AsyncClient

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json={"id": "user-1"})

    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw)
    )
    return requests


def test_legacy_key_is_sent_as_apikey_and_bearer(keys):
    keys(legacy=LEGACY)
    assert supa.service_headers() == {"apikey": LEGACY, "Authorization": f"Bearer {LEGACY}"}


def test_new_secret_key_goes_only_in_apikey(keys):
    keys(secret=SECRET)
    assert supa.service_headers({"Content-Type": "application/json"}) == {
        "apikey": SECRET,
        "Content-Type": "application/json",
    }


def test_secret_key_is_preferred_over_legacy(keys):
    keys(secret=SECRET, legacy=LEGACY)
    assert settings.supabase_key == SECRET
    assert "Authorization" not in supa.service_headers()
    assert supa.is_configured()


def test_heartbeat_uses_secret_key_only_in_apikey(keys, captured):
    keys(secret=SECRET)
    assert asyncio.run(supa.heartbeat()) == "write"
    req = captured[0]
    assert req.url.path == "/rest/v1/heartbeat"
    assert req.headers["apikey"] == SECRET
    assert "authorization" not in req.headers


def test_session_check_keeps_the_user_token_as_bearer(keys, captured):
    keys(secret=SECRET)
    assert asyncio.run(supa.validate_token("user-access-token")) == {"id": "user-1"}
    req = captured[0]
    assert req.url.path == "/auth/v1/user"
    assert req.headers["apikey"] == SECRET
    assert req.headers["authorization"] == "Bearer user-access-token"
