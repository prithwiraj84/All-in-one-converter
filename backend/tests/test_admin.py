import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.core import supa
from app.main import app

client = TestClient(app)

CONFIRMED = "2026-01-01T00:00:00Z"
TOKENS = {
    "admin-token": {"id": "u-admin", "email": "Boss@Example.com", "email_confirmed_at": CONFIRMED},
    "user-token": {"id": "u-1", "email": "someone@example.com", "email_confirmed_at": CONFIRMED},
    # Same address as the admin, but never confirmed (e.g. a squatted sign-up).
    "unconfirmed-token": {"id": "u-2", "email": "boss@example.com", "email_confirmed_at": None},
}


@pytest.fixture
def admin_env(monkeypatch):
    monkeypatch.setattr(settings, "admin_emails", "boss@example.com, other@example.com")
    monkeypatch.setattr(supa, "is_configured", lambda: True)

    async def validate_token(token):
        return TOKENS.get(token)

    async def effective_plan(*_a, **_k):
        return "free"

    async def not_owner(*_a, **_k):
        return False

    monkeypatch.setattr(supa, "validate_token", validate_token)
    monkeypatch.setattr(supa, "effective_plan", effective_plan)
    monkeypatch.setattr(supa, "is_paying_owner", not_owner)


def _auth(token):
    return {"Authorization": f"Bearer {token}"} if token else {}


def test_panel_hidden_without_admin_emails(monkeypatch):
    monkeypatch.setattr(settings, "admin_emails", "")
    assert client.get("/api/admin/logs", headers=_auth("admin-token")).status_code == 404


def test_requires_sign_in(admin_env):
    assert client.get("/api/admin/logs").status_code == 401
    assert client.get("/api/admin/logs", headers=_auth("bogus")).status_code == 401


def test_non_admin_is_forbidden(admin_env):
    assert client.get("/api/admin/logs", headers=_auth("user-token")).status_code == 403


def test_unconfirmed_admin_email_is_forbidden(admin_env):
    assert client.get("/api/admin/logs", headers=_auth("unconfirmed-token")).status_code == 403


def test_admin_email_is_allowed_case_insensitively(admin_env):
    res = client.get("/api/admin/logs", headers=_auth("admin-token"))
    assert res.status_code == 200
    assert "logs" in res.json()


def test_old_password_login_is_gone(admin_env):
    assert client.post("/api/admin/login", headers=_auth("admin-token")).status_code in (404, 405)


def test_me_plan_reports_admin_flag(admin_env):
    assert client.get("/api/me/plan", headers=_auth("admin-token")).json()["admin"] is True
    assert client.get("/api/me/plan", headers=_auth("user-token")).json()["admin"] is False
