"""Invite-a-friend rewards.

Every user gets a referral code (`?ref=CODE` links). When a new account claims
a code, both people get free days of a plan — when the friend verifies their
email ("signup") or makes their first payment ("purchase"), as set in Admin
Panel → Referrals. Guards: no self-referrals, only fresh accounts can claim, one
referrer per account, and a per-referrer monthly cap.

Rewards extend an active paid plan, or give the reward plan for N days to
someone on Free — they never downgrade anyone.
"""
from __future__ import annotations

import logging
import secrets
from datetime import datetime, timedelta, timezone

from app.config import settings
from app.core import admin_store as store, app_settings, email, plans
from app.core.errors import AdminStoreError, ProcessingError

logger = logging.getLogger("aio.referrals")
_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


class ReferralError(ProcessingError):
    def __init__(self, message: str, http_status: int = 400):
        super().__init__(message, code="referral", http_status=http_status)


def _ts(v: str | None) -> datetime | None:
    try:
        return datetime.fromisoformat(v.replace("Z", "+00:00")) if v else None
    except ValueError:
        return None


def normalize(code: str | None) -> str:
    return "".join(ch for ch in (code or "").upper() if ch.isalnum())[:16]


async def ensure_code(user_id: str) -> str:
    rows = await store._select("profiles", {"id": f"eq.{user_id}", "select": "referral_code", "limit": "1"})
    if rows and rows[0].get("referral_code"):
        return rows[0]["referral_code"]
    for _ in range(5):
        code = "".join(secrets.choice(_ALPHABET) for _ in range(8))
        try:
            if await store._update("profiles", {"id": f"eq.{user_id}"}, {"referral_code": code}):
                return code
            raise ReferralError("Account not found.", 404)
        except AdminStoreError as exc:
            if exc.http_status != 409:
                raise
    raise ReferralError("Couldn't create your invite code. Please try again.", 503)


async def public_info(code: str) -> dict:
    """What a visitor with a ?ref= link will get (no personal data)."""
    cfg = await app_settings.get("referrals")
    code = normalize(code)
    if not cfg["enabled"] or not code:
        return {"valid": False}
    rows = await store._select("profiles", {"referral_code": f"eq.{code}", "select": "id", "limit": "1"})
    await plans.load()
    return {
        "valid": bool(rows),
        "friend_days": cfg["friend_days"],
        "plan_name": plans.name(cfg["reward_plan"]),
        "trigger": cfg["trigger"],
    }


async def summary(user: dict) -> dict:
    cfg = await app_settings.get("referrals")
    await plans.load()
    code = await ensure_code(user["id"])
    rows = await store._select(
        "referrals", {"referrer_id": f"eq.{user['id']}", "select": "status,referrer_days,created_at", "limit": "1000"}
    )
    return {
        "enabled": bool(cfg["enabled"]),
        "code": code,
        "link": f"{settings.app_url.rstrip('/')}/?ref={code}",
        "friend_days": cfg["friend_days"],
        "referrer_days": cfg["referrer_days"],
        "plan_name": plans.name(cfg["reward_plan"]),
        "trigger": cfg["trigger"],
        "invited": len(rows),
        "rewarded": sum(1 for r in rows if r["status"] == "rewarded"),
        "days_earned": sum(int(r.get("referrer_days") or 0) for r in rows if r["status"] == "rewarded"),
    }


async def grant_days(user_id: str, days: int, reward_plan: str) -> str | None:
    """Add `days`: extend an active paid plan, else give `reward_plan`."""
    if days <= 0:
        return None
    rows = await store._select("profiles", {"id": f"eq.{user_id}", "select": "plan,pro_until", "limit": "1"})
    if not rows:
        return None
    now = datetime.now(timezone.utc)
    plan, until = rows[0].get("plan") or plans.FREE, _ts(rows[0].get("pro_until"))
    if plan != plans.FREE and (until is None or until > now):
        if until is None:
            return None  # open-ended plan: nothing to extend
        new_plan, new_until = plan, until + timedelta(days=days)
    else:
        if not plans.exists(reward_plan) or reward_plan == plans.FREE:
            return None
        new_plan, new_until = reward_plan, now + timedelta(days=days)
    await store._update("profiles", {"id": f"eq.{user_id}"},
                        {"plan": new_plan, "pro_until": new_until.isoformat(), "renewal_reminded_at": None})
    await store._request(
        "POST", "/rest/v1/subscriptions", params={"on_conflict": "user_id"},
        json={"user_id": user_id, "plan": new_plan, "status": "active", "current_period_end": new_until.isoformat()},
        prefer="resolution=merge-duplicates,return=minimal",
    )
    return new_until.isoformat()


async def _reward(ref: dict, cfg: dict) -> dict:
    """Grant both rewards for a pending referral (respecting the monthly cap)."""
    since = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
    recent = await store._select(
        "referrals",
        {"referrer_id": f"eq.{ref['referrer_id']}", "status": "eq.rewarded", "rewarded_at": f"gte.{since}",
         "referrer_days": "gt.0", "select": "id"},
    ) if ref.get("referrer_id") else []
    referrer_days = int(cfg["referrer_days"]) if ref.get("referrer_id") and len(recent) < int(cfg["monthly_cap"]) else 0
    friend_days = int(cfg["friend_days"])
    await plans.load()
    plan = cfg["reward_plan"]
    if friend_days:
        await grant_days(ref["referred_id"], friend_days, plan)
    if referrer_days:
        await grant_days(ref["referrer_id"], referrer_days, plan)
    row = {
        "status": "rewarded", "rewarded_at": datetime.now(timezone.utc).isoformat(),
        "friend_days": friend_days, "referrer_days": referrer_days,
        "reason": "" if referrer_days or not ref.get("referrer_id") else "referrer's monthly limit reached",
    }
    await store._update("referrals", {"id": f"eq.{ref['id']}"}, row)
    # Emails are a courtesy; never fail the reward over them.
    try:
        emails = await store._emails([u for u in (ref["referred_id"], ref.get("referrer_id")) if u])
        name = plans.name(plan)
        if friend_days and emails.get(ref["referred_id"]):
            await email.send_referral_reward(emails[ref["referred_id"]], friend_days, name, friend=True)
        if referrer_days and emails.get(ref.get("referrer_id")):
            await email.send_referral_reward(emails[ref["referrer_id"]], referrer_days, name, friend=False)
    except Exception:  # noqa: BLE001
        logger.warning("referral reward email failed", exc_info=True)
    return {**ref, **row}


async def claim(user: dict, code: str) -> dict:
    cfg = await app_settings.get("referrals")
    if not cfg["enabled"]:
        raise ReferralError("The referral program isn't running right now.")
    code = normalize(code)
    owners = await store._select("profiles", {"referral_code": f"eq.{code}", "select": "id", "limit": "1"})
    if not owners:
        raise ReferralError("That invite link isn't valid.", 404)
    referrer_id = owners[0]["id"]
    if referrer_id == user["id"]:
        raise ReferralError("You can't use your own invite link.")
    if not (user.get("email_confirmed_at") or user.get("confirmed_at")):
        raise ReferralError("Confirm your email address first, then open the invite link again.")
    me = await store._select("profiles", {"id": f"eq.{user['id']}", "select": "created_at", "limit": "1"})
    created = _ts(me[0].get("created_at")) if me else None
    max_age = timedelta(hours=int(cfg["max_account_age_hours"]))
    if not created or datetime.now(timezone.utc) - created > max_age:
        raise ReferralError("Invite links only work for new accounts.")
    try:
        resp = await store._request(
            "POST", "/rest/v1/referrals",
            json={"referrer_id": referrer_id, "referred_id": user["id"], "status": "pending"},
            prefer="return=representation",
        )
    except AdminStoreError as exc:
        if exc.http_status == 409:
            raise ReferralError("This account has already used an invite link.", 409) from exc
        raise
    ref = {"status": "pending", **resp.json()[0]}
    await store._update("profiles", {"id": f"eq.{user['id']}"}, {"referred_by": referrer_id})
    if cfg["trigger"] == "signup":
        ref = await _reward(ref, cfg)
    await plans.load()
    return {"status": ref["status"], "friend_days": ref.get("friend_days") or cfg["friend_days"],
            "plan_name": plans.name(cfg["reward_plan"]), "trigger": cfg["trigger"]}


async def on_first_purchase(user_id: str) -> None:
    """Payment hook: reward a pending 'purchase' referral (best-effort)."""
    try:
        cfg = await app_settings.get("referrals")
        if not cfg["enabled"] or cfg["trigger"] != "purchase":
            return
        rows = await store._select(
            "referrals", {"referred_id": f"eq.{user_id}", "status": "eq.pending", "select": "*", "limit": "1"}
        )
        if rows:
            await _reward(rows[0], cfg)
    except Exception:  # noqa: BLE001
        logger.warning("referral purchase reward failed for %s", user_id, exc_info=True)


# ── Admin ───────────────────────────────────────────────────────────
async def admin_list() -> list[dict]:
    rows = await store._select("referrals", {"select": "*", "order": "created_at.desc", "limit": "1000"})
    await store._with_emails(rows, key="referrer_id", field="referrer_email")
    await store._with_emails(rows, key="referred_id", field="referred_email")
    return rows


async def admin_reject(ref_id: str) -> None:
    rows = await store._update(
        "referrals", {"id": f"eq.{ref_id}", "status": "eq.pending"}, {"status": "rejected", "reason": "rejected by admin"}
    )
    if not rows:
        raise AdminStoreError("Only pending referrals can be rejected.", 404)
