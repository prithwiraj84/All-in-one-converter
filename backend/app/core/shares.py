"""Password-protected share links for converted files.

A link wraps one of the user's result files behind a random token, with an
expiry (never later than the file's own deletion time), an optional password
(stored only as a salted scrypt hash) and an optional download limit. Visitors
see the file name and size, enter the password if there is one, and get a
download ticket valid for five minutes. The file's direct link is never shown.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import re
import secrets
import time
from datetime import datetime, timedelta, timezone

from app.config import settings
from app.core import admin_store as store
from app.core.errors import AdminStoreError, ProcessingError

_LOCAL = re.compile(r"/api/files/download/([A-Za-z0-9]+)/([^/?#]+)")
_OBJECT = re.compile(r"/outputs/([A-Za-z0-9]+)/([^/?#]+)")
TICKET_SECONDS = 300


class ShareError(ProcessingError):
    def __init__(self, message: str, http_status: int = 400):
        super().__init__(message, code="share_link", http_status=http_status)


def parse_download(url: str | None) -> tuple[str, str] | None:
    """(job_id, filename) from a local download URL or an object-storage URL."""
    if not url:
        return None
    m = _LOCAL.search(url) or _OBJECT.search(url)
    if not m:
        return None
    from urllib.parse import unquote

    return m.group(1), unquote(m.group(2))


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return "scrypt$" + base64.b64encode(salt).decode() + "$" + base64.b64encode(digest).decode()


def check_password(password: str, stored: str) -> bool:
    try:
        _, salt_b64, digest_b64 = stored.split("$")
        digest = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt_b64), n=2**14, r=8, p=1, dklen=32)
        return hmac.compare_digest(digest, base64.b64decode(digest_b64))
    except (ValueError, TypeError):
        return False


def _ts(v: str | None) -> datetime | None:
    try:
        return datetime.fromisoformat(v.replace("Z", "+00:00")) if v else None
    except ValueError:
        return None


def _public(row: dict) -> dict:
    return {
        "id": row["id"], "token": row["token"], "filename": row["filename"], "size": row["size"],
        "expires_at": row["expires_at"], "has_password": bool(row.get("password_hash")),
        "max_downloads": row.get("max_downloads"), "downloads": row.get("downloads", 0),
        "revoked": row.get("revoked", False), "created_at": row.get("created_at"),
        "url": f"{settings.app_url.rstrip('/')}/s/{row['token']}",
    }


def state(row: dict) -> str:
    """active · expired · used_up · revoked"""
    if row.get("revoked"):
        return "revoked"
    exp = _ts(row.get("expires_at"))
    if exp and exp <= datetime.now(timezone.utc):
        return "expired"
    if row.get("max_downloads") and row.get("downloads", 0) >= row["max_downloads"]:
        return "used_up"
    return "active"


async def create(user_id: str, download_url: str, hours: int, password: str | None, max_downloads: int | None) -> dict:
    parsed = parse_download(download_url)
    if not parsed:
        raise ShareError("This file can't be shared.")
    job_id, filename = parsed
    files = await store._select(
        "files",
        {"user_id": f"eq.{user_id}", "storage_path": f"like.*{job_id}*", "select": "id,filename,size,expires_at",
         "order": "created_at.desc", "limit": "1"},
    )
    if not files:
        raise ShareError("File not found in your account. Only your own converted files can be shared.", 404)
    f = files[0]
    now = datetime.now(timezone.utc)
    file_expiry = _ts(f.get("expires_at"))
    if file_expiry and file_expiry <= now:
        raise ShareError("This file has already been deleted, so it can't be shared.")
    expires = now + timedelta(hours=hours)
    if file_expiry and file_expiry < expires:
        expires = file_expiry  # a link never outlives the file
    row = {
        "token": secrets.token_urlsafe(12),
        "user_id": user_id,
        "job_id": job_id,
        "filename": filename,
        "size": int(f.get("size") or 0),
        "password_hash": hash_password(password) if password else None,
        "expires_at": expires.isoformat(),
        "max_downloads": max_downloads,
    }
    resp = await store._request("POST", "/rest/v1/share_links", json=row, prefer="return=representation")
    return _public(resp.json()[0])


async def list_for(user_id: str) -> list[dict]:
    rows = await store._select(
        "share_links", {"user_id": f"eq.{user_id}", "select": "*", "order": "created_at.desc", "limit": "200"}
    )
    return [{**_public(r), "state": state(r)} for r in rows]


async def revoke(user_id: str, link_id: str) -> None:
    if not await store._update("share_links", {"id": f"eq.{link_id}", "user_id": f"eq.{user_id}"}, {"revoked": True}):
        raise ShareError("Link not found.", 404)


async def _by_token(token: str) -> dict:
    if not re.fullmatch(r"[A-Za-z0-9_-]{8,40}", token or ""):
        raise ShareError("This link isn't valid.", 404)
    rows = await store._select("share_links", {"token": f"eq.{token}", "select": "*", "limit": "1"})
    if not rows:
        raise ShareError("This link isn't valid.", 404)
    return rows[0]


async def info(token: str) -> dict:
    row = await _by_token(token)
    return {
        "filename": row["filename"], "size": row["size"], "expires_at": row["expires_at"],
        "has_password": bool(row.get("password_hash")), "state": state(row),
    }


def _ticket(token: str, expires: int) -> str:
    return hmac.new(settings.app_secret_key.encode(), f"share:{token}:{expires}".encode(), hashlib.sha256).hexdigest()


async def unlock(token: str, password: str | None) -> dict:
    row = await _by_token(token)
    st = state(row)
    if st != "active":
        raise ShareError({"expired": "This link has expired.", "used_up": "This link has reached its download limit.",
                          "revoked": "This link was turned off by its owner."}[st], 410)
    if row.get("password_hash") and not check_password(password or "", row["password_hash"]):
        raise ShareError("Wrong password.", 403)
    expires = int(time.time()) + TICKET_SECONDS
    return {"url": f"/api/shares/public/{token}/file?e={expires}&t={_ticket(token, expires)}"}


async def redeem(token: str, expires: int, ticket: str) -> dict:
    """Validate a download ticket and count the download. Returns the row."""
    if expires < time.time() or not hmac.compare_digest(_ticket(token, expires), ticket or ""):
        raise ShareError("This download link has expired. Open the share link again.", 403)
    row = await _by_token(token)
    if state(row) != "active":
        raise ShareError("This link is no longer available.", 410)
    try:
        await store._update("share_links", {"id": f"eq.{row['id']}"}, {"downloads": int(row.get("downloads") or 0) + 1})
    except AdminStoreError:
        pass  # counting is best-effort
    return row
