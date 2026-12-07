"""Admin panel data management: users, files, teams, API keys, site settings
and the custom site icon. Supabase is replaced by an in-memory fake at the
`admin_store._request` boundary, so the store's request building is tested too."""
import io
import json as jsonlib

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.core import admin_store
from app.main import app
from app.services import site_icon_service
from tests.conftest import ADMIN_ID

client = TestClient(app)
ADMIN = {"Authorization": "Bearer admin-token"}
USER = {"Authorization": "Bearer user-token"}
UID = "22222222-2222-4222-8222-222222222222"


class FakeSupabase:
    """Records every call and answers the handful of routes the store uses."""

    def __init__(self):
        self.calls: list[tuple] = []
        self.site: dict | None = None
        self.uploads: dict[str, bytes] = {}
        self.deleted_prefixes: list[str] = []
        self.rows: dict[str, list[dict]] = {"profiles": [], "conversions": [], "files": [], "teams": []}

    async def request(self, method, path, *, params=None, json=None, prefer=None, content=None,
                      content_type=None, headers=None):
        self.calls.append((method, path, params or {}, json))
        body: object = []
        if path == "/rest/v1/site_settings":
            if method == "GET":
                body = [{"data": self.site, "updated_at": "2026-11-28T00:00:00Z"}] if self.site else []
            else:
                self.site = json["data"]
        elif path.startswith("/storage/v1/object/list/"):
            body = [{"name": n.rsplit("/", 1)[1]} for n in self.uploads if n.startswith(json["prefix"] + "/")]
        elif path.startswith("/storage/v1/object/site-assets/"):
            self.uploads[path.removeprefix("/storage/v1/object/site-assets/")] = content
            body = {"Key": path}
        elif path == "/storage/v1/object/site-assets" and method == "DELETE":
            self.deleted_prefixes.extend(json["prefixes"])
        elif path in ("/auth/v1/admin/users", "/auth/v1/invite"):
            body = {"id": UID, "email": json["email"]}
        elif path.startswith("/auth/v1/admin/users/"):
            body = {"id": UID, "user_metadata": {"avatar_url": "a.png"}} if method == "GET" else {}
        elif path.startswith("/rest/v1/"):
            table = path.removeprefix("/rest/v1/")
            if method == "PATCH" and table == "profiles":
                body = [{"id": UID}]
            elif method in ("GET", "DELETE"):
                body = self.rows.get(table, [])
        return httpx.Response(200, content=jsonlib.dumps(body).encode())

    def find(self, method, path):
        return [c for c in self.calls if c[0] == method and c[1] == path]


@pytest.fixture
def fake(admin_env, monkeypatch):
    f = FakeSupabase()
    monkeypatch.setattr(admin_store, "_request", f.request)
    return f


def _png(size=(256, 256), color=(37, 99, 235, 255)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGBA", size, color).save(buf, "PNG")
    return buf.getvalue()


# ── Access control ──────────────────────────────────────────────────
@pytest.mark.parametrize(
    "method,path",
    [
        ("get", "/api/admin/users"),
        ("delete", f"/api/admin/users/{UID}"),
        ("get", "/api/admin/files"),
        ("delete", "/api/admin/files/expired"),
        ("get", "/api/admin/teams"),
        ("get", "/api/admin/api-keys"),
        ("get", "/api/admin/payments"),
        ("put", "/api/admin/site"),
        ("delete", "/api/admin/site/icon"),
    ],
)
def test_crud_endpoints_are_admin_only(fake, method, path):
    assert getattr(client, method)(path, headers=USER).status_code == 403
    assert fake.calls == []


# ── Users ───────────────────────────────────────────────────────────
def test_list_users_counts_conversions_and_sanitizes_search(fake):
    fake.rows["profiles"] = [{"id": UID, "email": "a@b.co", "plan": "free"}]
    fake.rows["conversions"] = [
        {"user_id": UID, "created_at": "2026-11-01T00:00:00Z"},
        {"user_id": UID, "created_at": "2026-11-20T00:00:00Z"},
    ]
    res = client.get("/api/admin/users", params={"q": 'jo),plan.eq.pro("*', "plan": "pro"}, headers=ADMIN)
    assert res.status_code == 200
    user = res.json()["users"][0]
    assert user["conversions"] == 2 and user["last_active"] == "2026-11-20T00:00:00Z"
    params = fake.find("GET", "/rest/v1/profiles")[0][2]
    # PostgREST syntax characters are stripped, so a search can't add filters.
    assert params["or"] == '(email.ilike."*joplan.eq.pro*",name.ilike."*joplan.eq.pro*")'
    assert params["plan"] == "eq.pro"


def test_create_user_with_password_and_paid_plan(fake):
    res = client.post(
        "/api/admin/users",
        json={"email": " New@Example.com ", "name": "New", "password": "secret123", "plan": "pro", "days": 30},
        headers=ADMIN,
    )
    assert res.status_code == 201
    assert res.json() == {"id": UID, "email": "new@example.com", "invited": False}
    body = fake.find("POST", "/auth/v1/admin/users")[0][3]
    assert body["email_confirm"] is True and body["user_metadata"] == {"full_name": "New"}
    plan = fake.find("PATCH", "/rest/v1/profiles")[0][3]
    assert plan["plan"] == "pro" and plan["pro_until"]
    assert fake.find("POST", "/rest/v1/subscriptions")[0][3]["status"] == "active"


def test_create_user_without_password_sends_invite(fake):
    res = client.post("/api/admin/users", json={"email": "invitee@example.com"}, headers=ADMIN)
    assert res.status_code == 201 and res.json()["invited"] is True
    assert fake.find("POST", "/auth/v1/invite")
    assert not fake.find("PATCH", "/rest/v1/profiles")  # free plan: nothing to set


@pytest.mark.parametrize(
    "body",
    [{"email": "not-an-email"}, {"email": "a@b.co", "plan": "gold"}, {"email": "a@b.co", "password": "123"}],
)
def test_create_user_validation(fake, body):
    assert client.post("/api/admin/users", json=body, headers=ADMIN).status_code == 422
    # Loading the plan list (and filling an empty plans table) is fine; no user is created.
    assert [c for c in fake.calls if c[1] != "/rest/v1/plans"] == []


def test_update_user_keeps_other_metadata(fake):
    fake.rows["profiles"] = [{"id": UID, "email": "x@y.co", "name": "Renamed"}]
    res = client.patch(f"/api/admin/users/{UID}", json={"name": "Renamed", "plan": "free"}, headers=ADMIN)
    assert res.status_code == 200
    put = fake.find("PUT", f"/auth/v1/admin/users/{UID}")[0][3]
    assert put["user_metadata"] == {"avatar_url": "a.png", "full_name": "Renamed"}
    assert "email" not in put


def test_update_user_rejects_empty_and_bad_ids(fake):
    assert client.patch(f"/api/admin/users/{UID}", json={}, headers=ADMIN).status_code == 400
    assert client.patch("/api/admin/users/abc", json={"name": "x"}, headers=ADMIN).status_code == 400
    assert fake.calls == []


def test_admin_cannot_delete_own_account(fake):
    assert client.delete(f"/api/admin/users/{ADMIN_ID}", headers=ADMIN).status_code == 400
    assert client.delete(f"/api/admin/users/{UID}", headers=ADMIN).status_code == 200
    assert fake.find("DELETE", f"/auth/v1/admin/users/{UID}")


# ── Files, teams, keys ──────────────────────────────────────────────
def test_delete_missing_file_is_404(fake):
    assert client.delete(f"/api/admin/files/{UID}", headers=ADMIN).status_code == 404


def test_delete_expired_files_reports_count(fake):
    fake.rows["files"] = [{"id": "f1"}, {"id": "f2"}]
    res = client.delete("/api/admin/files/expired", headers=ADMIN)
    assert res.json() == {"deleted": 2}
    assert fake.find("DELETE", "/rest/v1/files")[0][2]["expires_at"].startswith("lt.")


def test_list_files_adds_owner_email(fake):
    fake.rows["files"] = [{"id": "f1", "user_id": UID}]
    fake.rows["profiles"] = [{"id": UID, "email": "owner@example.com"}]
    res = client.get("/api/admin/files", headers=ADMIN)
    assert res.json()["files"][0]["user_email"] == "owner@example.com"


def test_rename_missing_team_is_404(fake):
    res = client.patch(f"/api/admin/teams/{UID}", json={"name": "Ops"}, headers=ADMIN)
    assert res.status_code == 404


# ── Site settings & icon ────────────────────────────────────────────
SETTINGS = {
    "site_name": "My Converter",
    "short_name": "MyConv",
    "tagline": "Files, fast.",
    "description": "Convert anything.",
    "contact_email": "hello@example.com",
    "theme_color": "#FF0000",
    "background_color": "#ffffff",
    "announcement": {"enabled": True, "text": "New tools!", "link": "/tools", "tone": "success"},
}


def test_site_settings_defaults_then_save(fake):
    res = client.get("/api/admin/site", headers=ADMIN)
    assert res.json()["site_name"] == admin_store.DEFAULT_SITE_SETTINGS["site_name"]
    fake.site = {**admin_store.DEFAULT_SITE_SETTINGS, "icon": {"version": "v1", "base_url": "https://x/v1"}}

    saved = client.put("/api/admin/site", json=SETTINGS, headers=ADMIN).json()
    assert saved["site_name"] == "My Converter" and saved["theme_color"] == "#ff0000"
    assert saved["announcement"]["tone"] == "success"
    assert saved["icon"] == {"version": "v1", "base_url": "https://x/v1"}  # icon untouched


@pytest.mark.parametrize(
    "patch",
    [
        {"theme_color": "red"},
        {"contact_email": "nope"},
        {"site_name": ""},
        {"announcement": {"enabled": True, "text": "x", "link": "javascript:alert(1)"}},
        {"announcement": {"enabled": True, "text": "x", "link": "//evil.example"}},
        {"announcement": {"enabled": True, "text": "x", "tone": "danger"}},
    ],
)
def test_site_settings_validation(fake, patch):
    assert client.put("/api/admin/site", json={**SETTINGS, **patch}, headers=ADMIN).status_code == 422
    assert fake.site is None


def test_icon_upload_renders_all_sizes_and_replaces_old_set(fake):
    fake.site = {**admin_store.DEFAULT_SITE_SETTINGS, "icon": {"version": "old", "base_url": "x"}}
    fake.uploads["icons/old/icon-512.png"] = b"old"

    res = client.post("/api/admin/site/icon", files={"file": ("logo.png", _png(), "image/png")}, headers=ADMIN)
    assert res.status_code == 200, res.text
    icon = res.json()["icon"]
    new = {k for k in fake.uploads if k.startswith(f"icons/{icon['version']}/")}
    assert {k.rsplit("/", 1)[1] for k in new} == set(site_icon_service.ICON_FILES)
    assert icon["base_url"].endswith(f"/storage/v1/object/public/site-assets/icons/{icon['version']}")
    assert fake.deleted_prefixes == ["icons/old/icon-512.png"]


def test_icon_upload_rejects_non_images(fake):
    res = client.post("/api/admin/site/icon", files={"file": ("a.txt", b"hello", "text/plain")}, headers=ADMIN)
    assert res.status_code == 400
    assert "supported image" in res.json()["detail"]
    assert fake.uploads == {}


def test_reset_icon(fake):
    fake.site = {**admin_store.DEFAULT_SITE_SETTINGS, "icon": {"version": "v9", "base_url": "x"}}
    assert client.delete("/api/admin/site/icon", headers=ADMIN).json()["icon"] is None


# ── Icon rendering ──────────────────────────────────────────────────
def test_render_icons_sizes():
    icons = site_icon_service.render_icons(_png((300, 200)), "#2563eb")
    sizes = {name: Image.open(io.BytesIO(data)).size for name, (data, _) in icons.items() if name.endswith(".png")}
    assert sizes == {
        "icon-32.png": (32, 32),
        "apple-touch-icon.png": (180, 180),
        "icon-192.png": (192, 192),
        "icon-512.png": (512, 512),
        "icon-maskable-512.png": (512, 512),
    }
    # Maskable icon: background fills the corners (art sits in the safe zone).
    corner = Image.open(io.BytesIO(icons["icon-maskable-512.png"][0])).convert("RGB").getpixel((2, 2))
    assert corner == (37, 99, 235)
    # Apple icon is flattened — no transparency.
    assert Image.open(io.BytesIO(icons["apple-touch-icon.png"][0])).mode == "RGB"
    assert icons["favicon.ico"][1] == "image/x-icon"


def test_render_icons_rejects_tiny_images():
    with pytest.raises(ValueError, match="too small"):
        site_icon_service.render_icons(_png((64, 64)))


def test_merge_site_settings_ignores_unknown_keys():
    merged = admin_store.merge_site_settings({"site_name": "X", "evil": 1, "announcement": {"text": "hi"}})
    assert merged["site_name"] == "X" and "evil" not in merged
    assert merged["announcement"] == {**admin_store.DEFAULT_SITE_SETTINGS["announcement"], "text": "hi"}
    assert jsonlib.dumps(merged)  # JSON-serialisable for the jsonb column
