"""Student verification: a free plan (Pro by default) while verified.

What is checked, honestly:
  1. the email ends with an academic domain (.edu, .ac.in, … — editable by admins),
  2. that domain accepts email (it has MX records — a real, working mail domain),
  3. the person can read that inbox right now (a 6-digit code sent to it).
That proves an active academic mailbox. It can't prove current enrollment
(graduates sometimes keep their address), so verification expires after
`valid_months` and must be repeated, one student email unlocks one account
only, and admins can revoke it.

What a verified student gets:
  * the `free_plan` (Admin Panel → Students) until the verification expires.
    The days are added to any days of that plan already paid for, so paying
    customers lose nothing; re-verifying early only adds the extra time.
    Someone on a different paid plan (e.g. Business) keeps it, and moves to
    the student plan when it ends (see `plan_floor`). When the verification
    expires or is revoked, the student days end and the account returns to
    Free (or to whatever paid time is left).
  * any coupon with "Students only" switched on (Admin Panel → Coupons).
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
from app.core import admin_store as store, app_settings, email, plans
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


def _ts(v: str | None) -> datetime | None:
    try:
        return datetime.fromisoformat(v.replace("Z", "+00:00")) if v else None
    except ValueError:
        return None


async def free_plan(cfg: dict | None = None) -> str | None:
    """The plan verified students get for free, or None if there isn't one."""
    cfg = cfg or await app_settings.get("students")
    key = (cfg.get("free_plan") or "").strip()
    if not key or key == plans.FREE:
        return None
    await plans.load()
    return key if plans.exists(key) else None


async def _set_plan(user_id: str, plan: str, until: datetime | None) -> None:
    await store._update(
        "profiles", {"id": f"eq.{user_id}"},
        {"plan": plan, "pro_until": until.isoformat() if until else None, "renewal_reminded_at": None},
    )
    await store._request(
        "POST", "/rest/v1/subscriptions", params={"on_conflict": "user_id"},
        json={"user_id": user_id, "plan": plan, "status": "active" if plan != plans.FREE else "canceled",
              "current_period_end": until.isoformat() if until else None},
        prefer="resolution=merge-duplicates,return=minimal",
    )


async def _grant(user_id: str, plan: str, old_until: datetime | None, new_until: datetime) -> None:
    """Give `plan` for the newly verified time (only the part not already
    covered by an earlier verification), on top of any days already held."""
    now = datetime.now(timezone.utc)
    added = new_until - max(now, old_until or now)
    if added.total_seconds() <= 0:
        return
    rows = await store._select("profiles", {"id": f"eq.{user_id}", "select": "plan,pro_until", "limit": "1"})
    if not rows:
        return
    cur, cur_until = rows[0].get("plan") or plans.FREE, _ts(rows[0].get("pro_until"))
    active = cur != plans.FREE and (cur_until is None or cur_until > now)
    if active and (cur != plan or cur_until is None):
        return  # another paid plan, or one that never ends: nothing to add (see plan_floor)
    await _set_plan(user_id, plan, (cur_until if active else now) + added)


async def plan_floor(user_id: str) -> tuple[str, str] | None:
    """When someone's paid plan lapses while they're a verified student, the
    plan they drop to: (student plan, verification expiry). None otherwise."""
    try:
        cfg = await app_settings.get("students")
        plan = await free_plan(cfg)
        if not plan:
            return None
        rows = await store._select("profiles", {"id": f"eq.{user_id}", "select": "student_until", "limit": "1"})
        until = _ts(rows[0].get("student_until")) if rows else None
        if not until or until <= datetime.now(timezone.utc):
            return None
        await _set_plan(user_id, plan, until)
        return plan, until.isoformat()
    except Exception:  # noqa: BLE001 - never block plan checks (e.g. before the schema update)
        logger.warning("student plan floor failed", exc_info=True)
        return None


async def status(user_id: str) -> dict:
    cfg = await app_settings.get("students")
    rows = await store._select("profiles", {"id": f"eq.{user_id}", "select": "student_email,student_until", "limit": "1"})
    p = rows[0] if rows else {}
    until = p.get("student_until")
    active = bool(until) and datetime.fromisoformat(until.replace("Z", "+00:00")) > datetime.now(timezone.utc)
    plan = await free_plan(cfg)
    return {
        "enabled": bool(cfg["enabled"]),
        "verified": active,
        "email": p.get("student_email") if active else None,
        "until": until if active else None,
        "valid_months": cfg["valid_months"],
        "free_plan": plan,
        "free_plan_name": plans.name(plan) if plan else None,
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
    before = await store._select("profiles", {"id": f"eq.{user['id']}", "select": "student_until", "limit": "1"})
    old_until = _ts(before[0].get("student_until")) if before else None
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
    plan = await free_plan(cfg)
    if plan:
        await _grant(user["id"], plan, old_until, until)
    return await status(user["id"])


# ── Admin ───────────────────────────────────────────────────────────
async def admin_list() -> list[dict]:
    return await store._select(
        "profiles",
        {"student_email": "not.is.null", "select": "id,email,name,student_email,student_until,plan",
         "order": "student_until.desc", "limit": "1000"},
    )


async def admin_revoke(user_id: str) -> None:
    rows = await store._select(
        "profiles", {"id": f"eq.{user_id}", "select": "plan,pro_until,student_until", "limit": "1"}
    )
    if not rows:
        raise AdminStoreError("User not found.", 404)
    p, now = rows[0], datetime.now(timezone.utc)
    await store._update("profiles", {"id": f"eq.{user_id}"}, {"student_email": None, "student_until": None})
    # Take back the student days still to come; any paid days stay.
    plan, until, student_until = p.get("plan"), _ts(p.get("pro_until")), _ts(p.get("student_until"))
    if plan and plan == await free_plan() and until and student_until and student_until > now:
        left = until - (student_until - now)
        if left > now:
            await _set_plan(user_id, plan, left)
        else:
            await _set_plan(user_id, plans.FREE, None)
