from fastapi.testclient import TestClient

from app.config import settings
from app.main import app

client = TestClient(app)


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
