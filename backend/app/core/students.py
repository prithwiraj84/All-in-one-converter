"""Student verification for the student discount.

What is checked, honestly:
  1. the email ends with an academic domain (.edu, .ac.in, … — editable by admins),
  2. that domain accepts email (it has MX records — a real, working mail domain),
  3. the person can read that inbox right now (a 6-digit code sent to it).
That proves an active academic mailbox. It can't prove current enrollment
(graduates sometimes keep their address), so verification expires after
`valid_months` and must be repeated, one student email unlocks one account
only, and admins can revoke it.

The discount itself is a coupon with "Students only" switched on (Admin Panel
→ Coupons), usually set to apply automatically.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone

import httpx

from app.config import settings
from app.core import admin_store as store, app_settings, email
from app.core.errors import AdminStoreError, ProcessingError

logger = logging.getLogger("aio.students")

CODE_MINUTES = 15
MAX_ATTEMPTS = 5
MAX_CODES_PER_HOUR = 3
_EMAIL = re.compile(r"^[^\s@]+@([a-z0-9-]+\.)+[a-z]{2,}$")


class StudentError(ProcessingError):
    def __init__(self, message: str, http_status: int = 400):
        super().__init__(message, code="student_verification", http_status=http_status)


def domain_allowed(domain: str, allowed: list[str]) -> bool:
    """`.ac.in` matches any domain ending in .ac.in; `iitb.ac.in` matches it
    and its subdomains (e.g. ee.iitb.ac.in)."""
    domain = domain.lower().strip(".")
    for entry in allowed:
        e = entry.lower().strip()
        if not e:
            continue
        if e.startswith("."):
            if domain.endswith(e) and len(domain) > len(e):
                return True
        elif domain == e or domain.endswith("." + e):
            return True
    return False


async def has_mail_server(domain: str) -> bool | None:
    """True/False from a DNS-over-HTTPS MX lookup; None if DNS couldn't be asked."""
    try:
        async with httpx.AsyncClient(timeout=6) as client:
            resp = await client.get(
                "https://cloudflare-dns.com/dns-query",
                params={"name": domain, "type": "MX"},
                headers={"accept": "application/dns-json"},
            )
        data = resp.json()
        return any(a.get("type") == 15 for a in data.get("Answer") or [])
    except Exception:  # noqa: BLE001 - the emailed code still proves the inbox
        return None


def _hash(user_id: str, code: str) -> str:
    return hmac.new(settings.app_secret_key.encode(), f"{user_id}:{code}".encode(), hashlib.sha256).hexdigest()


async def status(user_id: str) -> dict:
    cfg = await app_settings.get("students")
    rows = await store._select("profiles", {"id": f"eq.{user_id}", "select": "student_email,student_until", "limit": "1"})
    p = rows[0] if rows else {}
    until = p.get("student_until")
    active = bool(until) and datetime.fromisoformat(until.replace("Z", "+00:00")) > datetime.now(timezone.utc)
    return {
        "enabled": bool(cfg["enabled"]),
        "verified": active,
        "email": p.get("student_email") if active else None,
        "until": until if active else None,
        "valid_months": cfg["valid_months"],
    }


async def is_verified(user_id: str) -> bool:
    try:
        rows = await store._select("profiles", {"id": f"eq.{user_id}", "select": "student_until", "limit": "1"})
    except AdminStoreError:
        return False
    until = rows[0].get("student_until") if rows else None
    return bool(until) and datetime.fromisoformat(until.replace("Z", "+00:00")) > datetime.now(timezone.utc)


async def start(user: dict, address: str) -> dict:
    cfg = await app_settings.get("students")
    if not cfg["enabled"]:
        raise StudentError("Student discounts aren't available right now.")
    addr = (address or "").strip().lower()
    if not _EMAIL.match(addr):
        raise StudentError("Enter a valid email address.")
    domain = addr.split("@", 1)[1]
    if not domain_allowed(domain, cfg["domains"]):
        raise StudentError(
            "That doesn't look like a school or university email. Use the address your college gave you "
            "(for example one ending in .ac.in or .edu)."
        )
    if await has_mail_server(domain) is False:
        raise StudentError("That email domain can't receive mail. Check the address and try again.")
    taken = await store._select(
        "profiles", {"student_email": f"eq.{addr}", "id": f"neq.{user['id']}", "select": "id", "limit": "1"}
    )
    if taken:
        raise StudentError("This student email is already linked to another account.", 409)
    since = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    recent = await store._select(
        "student_verifications", {"user_id": f"eq.{user['id']}", "created_at": f"gte.{since}", "select": "id"}
    )
    if len(recent) >= MAX_CODES_PER_HOUR:
        raise StudentError("Too many codes requested. Try again in an hour.", 429)
    if not email.can_send():
        raise StudentError("Email sending isn't set up on this site yet, so codes can't be sent.", 503)

    code = f"{secrets.randbelow(10**6):06d}"
    await store._request(
        "POST", "/rest/v1/student_verifications",
        json={"user_id": user["id"], "email": addr, "code_hash": _hash(user["id"], code),
              "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=CODE_MINUTES)).isoformat()},
        prefer="return=minimal",
    )
    if not await email.send_student_code(addr, code, CODE_MINUTES):
        raise StudentError("We couldn't send the code. Please try again in a minute.", 502)
    return {"sent_to": addr, "expires_in_minutes": CODE_MINUTES}


async def confirm(user: dict, code: str) -> dict:
    cfg = await app_settings.get("students")
    code = re.sub(r"\D", "", code or "")
    now = datetime.now(timezone.utc)
    rows = await store._select(
        "student_verifications",
        {"user_id": f"eq.{user['id']}", "expires_at": f"gt.{now.isoformat()}", "select": "*",
         "order": "created_at.desc", "limit": "1"},
    )
    if not rows:
        raise StudentError("That code has expired. Request a new one.")
    v = rows[0]
    attempts = int(v.get("attempts") or 0)
    if attempts >= MAX_ATTEMPTS:
        raise StudentError("Too many wrong tries. Request a new code.", 429)
    if not hmac.compare_digest(v["code_hash"], _hash(user["id"], code)):
        await store._update("student_verifications", {"id": f"eq.{v['id']}"}, {"attempts": attempts + 1})
        left = MAX_ATTEMPTS - attempts - 1
        raise StudentError(f"That code isn't right. {left} {'try' if left == 1 else 'tries'} left.")
    until = now + timedelta(days=30 * int(cfg["valid_months"]))
    try:
        await store._update(
            "profiles", {"id": f"eq.{user['id']}"},
            {"student_email": v["email"], "student_until": until.isoformat()},
        )
    except AdminStoreError as exc:
        if exc.http_status == 409:
            raise StudentError("This student email is already linked to another account.", 409) from exc
        raise
    await store._delete("student_verifications", {"user_id": f"eq.{user['id']}"})
    return await status(user["id"])


# ── Admin ───────────────────────────────────────────────────────────
async def admin_list() -> list[dict]:
    return await store._select(
        "profiles",
        {"student_email": "not.is.null", "select": "id,email,name,student_email,student_until,plan",
         "order": "student_until.desc", "limit": "1000"},
    )


async def admin_revoke(user_id: str) -> None:
    rows = await store._update(
        "profiles", {"id": f"eq.{user_id}"}, {"student_email": None, "student_until": None}
    )
    if not rows:
        raise AdminStoreError("User not found.", 404)
