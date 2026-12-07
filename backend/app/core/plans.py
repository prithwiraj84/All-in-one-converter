"""Plan catalog — every plan, its price and its limits, edited in Admin Panel → Plans.

Plans live in the Supabase `plans` table. This module keeps an in-memory copy
(refreshed at most once a minute) so the hot paths — quota checks, file
retention, checkout — read limits without a database round trip. When the table
is missing (schema not re-run) or Supabase is down, the built-in Free / Pro /
Business plans below are used; when the table exists but is empty, those
built-ins are written to it once, using the current env prices.

Everything plan-specific in the app reads from here, never from plan names:
  limits    → max file size, storage, daily conversions, file retention
  features  → show_ads, api_access (REST API keys), team_access (team workspace)
  checkout  → price (paise) and period_days, purchasable
  pricing   → name, description, features, cta, badge, visible, sort_order
"""
from __future__ import annotations

import asyncio
import logging
import time
from datetime import datetime, timezone

from app.config import settings
from app.core import admin_store as store
from app.core.errors import AdminStoreError

logger = logging.getLogger("aio.plans")

FREE = "free"
MB = 1024 * 1024
_TTL_SECONDS = 60
FIELDS = (
    "key", "name", "description", "price", "period_days", "max_file_mb", "storage_mb", "daily_tasks",
    "retention_minutes", "show_ads", "api_access", "team_access", "features", "cta", "badge", "visible",
    "purchasable", "sort_order", "compare_to",
)
_SELECT = ",".join(FIELDS) + ",created_at,updated_at"


def default_plans() -> list[dict]:
    """The built-in plans (what the site offered before plans were editable)."""
    paid_retention = settings.paid_retention_minutes
    return [
        {
            "key": "free", "name": "Free", "description": "Everything you need for everyday file tasks.",
            "price": 0, "period_days": 30, "max_file_mb": 10, "storage_mb": 100, "daily_tasks": 5,
            "retention_minutes": settings.file_retention_minutes,
            "show_ads": True, "api_access": False, "team_access": False,
            "features": [
                "Access to all 100+ tools", "Up to 10 MB per file", "100 MB total storage",
                "5 conversions per day", "Files auto-delete after 60 min", "Ad-supported",
            ],
            "cta": "Start Free", "badge": "", "visible": True, "purchasable": False, "sort_order": 0,
        },
        {
            "key": "pro", "name": "Pro", "description": "For professionals who convert files every day.",
            "price": settings.razorpay_pro_amount, "period_days": settings.pro_period_days,
            "max_file_mb": 1024, "storage_mb": 2048, "daily_tasks": None, "retention_minutes": paid_retention,
            "show_ads": False, "api_access": False, "team_access": False,
            "features": [
                "Everything in Free", "Up to 1 GB per file", "2 GB total storage", "Unlimited conversions",
                "Files kept for 1 day", "No ads, ever",
            ],
            "cta": "Upgrade to Pro", "badge": "Most popular", "visible": True, "purchasable": True, "sort_order": 1,
        },
        {
            "key": "business", "name": "Business", "description": "For teams that need scale, an API and shared access.",
            "price": settings.razorpay_business_amount, "period_days": settings.business_period_days,
            "max_file_mb": 5120, "storage_mb": 20480, "daily_tasks": None, "retention_minutes": paid_retention,
            "show_ads": False, "api_access": True, "team_access": True,
            "features": [
                "Everything in Pro", "20 GB total storage", "Team workspaces & roles", "REST API access",
                "Priority email support", "Custom limits & volume pricing",
            ],
            "cta": "Upgrade to Business", "badge": "", "visible": True, "purchasable": True, "sort_order": 2,
        },
    ]


def normalize(row: dict) -> dict:
    """A plan row with every field present and typed (DB rows may be partial)."""
    out = {k: row.get(k) for k in FIELDS}
    out["name"] = str(out["name"] or out["key"]).strip()
    out["description"] = str(out["description"] or "")
    for k, default in (("price", 0), ("period_days", 30), ("max_file_mb", 10), ("storage_mb", 100),
                       ("retention_minutes", 60), ("sort_order", 0)):
        try:
            out[k] = int(out[k]) if out[k] is not None else default
        except (TypeError, ValueError):
            out[k] = default
    out["daily_tasks"] = int(out["daily_tasks"]) if out["daily_tasks"] not in (None, "") else None
    for k in ("show_ads", "api_access", "team_access", "visible", "purchasable"):
        out[k] = bool(out[k])
    out["features"] = [str(f) for f in (out["features"] or []) if str(f).strip()]
    out["cta"] = str(out["cta"] or "")
    out["compare_to"] = str(out["compare_to"]) if out.get("compare_to") else None
    out["badge"] = str(out["badge"] or "")
    if out["key"] == FREE or out["price"] <= 0:
        out["purchasable"] = False  # nothing to pay for
    for k in ("created_at", "updated_at"):
        if row.get(k):
            out[k] = row[k]
    return out


# ── Cache ───────────────────────────────────────────────────────────
_state: dict = {"plans": None, "loaded_at": 0.0, "from_db": False}
_lock = asyncio.Lock()


def reset() -> None:
    """Forget the cached catalog (tests, and after an admin edit)."""
    _state.update(plans=None, loaded_at=0.0, from_db=False)


def invalidate() -> None:
    _state["loaded_at"] = 0.0


def _sorted(rows: list[dict]) -> list[dict]:
    return sorted(rows, key=lambda p: (p["sort_order"], p["price"], p["key"]))


async def _fetch() -> list[dict] | None:
    """Plans from Supabase; None when they can't be read (use what we have)."""
    try:
        rows = await store._select("plans", {"select": _SELECT, "order": "sort_order.asc", "limit": "200"})
    except AdminStoreError:
        return None
    if rows:
        return [normalize(r) for r in rows]
    # Table exists but is empty: write the built-in plans once (env prices).
    defaults = default_plans()
    try:
        await store._request(
            "POST", "/rest/v1/plans", json=defaults, params={"on_conflict": "key"},
            prefer="resolution=ignore-duplicates,return=minimal",
        )
        logger.info("plans table seeded with the built-in plans")
    except AdminStoreError:
        logger.warning("could not seed the plans table", exc_info=True)
    return [normalize(r) for r in defaults]


async def load(force: bool = False) -> dict[str, dict]:
    """The catalog, refreshed when older than a minute. Never raises."""
    fresh = time.monotonic() - _state["loaded_at"] < _TTL_SECONDS
    if not force and _state["plans"] is not None and fresh:
        return snapshot()
    async with _lock:
        if not force and _state["plans"] is not None and time.monotonic() - _state["loaded_at"] < _TTL_SECONDS:
            return snapshot()
        rows = await _fetch()
        if rows is not None:
            _state.update(plans=_sorted(rows), from_db=True)
        elif _state["plans"] is None:
            _state.update(plans=_sorted([normalize(r) for r in default_plans()]), from_db=False)
        _state["loaded_at"] = time.monotonic()
    return snapshot()


def snapshot() -> dict[str, dict]:
    """Current catalog without I/O (built-ins until the first load)."""
    rows = _state["plans"] or _sorted([normalize(r) for r in default_plans()])
    return {p["key"]: p for p in rows}


def ordered() -> list[dict]:
    return list(snapshot().values())


# ── Lookups (sync, on the cached catalog) ───────────────────────────
def get(key: str | None) -> dict | None:
    return snapshot().get(key or "")


def resolve(key: str | None) -> dict:
    """The plan, or Free for unknown / missing keys (fail safe)."""
    cat = snapshot()
    return cat.get(key or FREE) or cat.get(FREE) or normalize(default_plans()[0])


def exists(key: str | None) -> bool:
    return get(key) is not None


def name(key: str | None) -> str:
    p = get(key)
    return p["name"] if p else (key or FREE).capitalize()


def price(key: str | None) -> int | None:
    """What one period costs, if the plan can be bought right now."""
    p = get(key)
    return p["price"] if p and p["purchasable"] and p["price"] > 0 else None


def period_days(key: str | None) -> int:
    p = get(key)
    return p["period_days"] if p else 30


def retention_minutes(key: str | None) -> int:
    return resolve(key)["retention_minutes"]


def has(key: str | None, feature: str) -> bool:
    """show_ads / api_access / team_access for a plan (unknown plan → Free)."""
    return bool(resolve(key).get(feature))


def keys_with(feature: str) -> list[str]:
    return [p["key"] for p in ordered() if p.get(feature)]


def paid_keys() -> list[str]:
    """Plans that cost money (the ones coupons can discount)."""
    return [p["key"] for p in ordered() if p["price"] > 0]


def public_list() -> list[dict]:
    """Plans for the pricing page and checkout (visible ones, in order)."""
    return [{k: p[k] for k in FIELDS} for p in ordered() if p["visible"]]


# ── Admin CRUD ──────────────────────────────────────────────────────
async def _subscribers() -> dict[str, int]:
    """People on each plan right now (paid plans only count unexpired access)."""
    rows = await store._select("profiles", {"select": "plan,pro_until", "limit": "100000"})
    now = datetime.now(timezone.utc)
    counts: dict[str, int] = {}
    for r in rows:
        plan = r.get("plan") or FREE
        until = r.get("pro_until")
        if plan != FREE and until:
            try:
                if datetime.fromisoformat(until.replace("Z", "+00:00")) <= now:
                    plan = FREE  # lapsed
            except ValueError:
                pass
        counts[plan] = counts.get(plan, 0) + 1
    return counts


async def admin_list() -> list[dict]:
    cat = await load(force=True)
    if not _state["from_db"]:
        raise AdminStoreError("The plans table doesn't exist yet — re-run supabase/schema.sql in Supabase.", 503)
    try:
        counts = await _subscribers()
    except AdminStoreError:
        counts = {}
    return [{**p, "subscribers": counts.get(k, 0)} for k, p in cat.items()]


async def admin_create(row: dict) -> dict:
    try:
        resp = await store._request("POST", "/rest/v1/plans", json=row, prefer="return=representation")
    except AdminStoreError as exc:
        if exc.http_status == 409:
            raise AdminStoreError(f"A plan with the ID “{row['key']}” already exists.", 409) from exc
        raise
    await load(force=True)
    return normalize(resp.json()[0])


async def admin_update(key: str, row: dict) -> dict:
    data = {k: v for k, v in row.items() if k != "key"}
    data["updated_at"] = datetime.now(timezone.utc).isoformat()
    rows = await store._update("plans", {"key": f"eq.{key}"}, data)
    if not rows:
        raise AdminStoreError("Plan not found.", 404)
    await load(force=True)
    return normalize(rows[0])


async def admin_delete(key: str) -> None:
    if key == FREE:
        raise AdminStoreError("The Free plan can't be deleted — everyone without a paid plan uses it.", 400)
    users = await store._select("profiles", {"plan": f"eq.{key}", "select": "id", "limit": "1"})
    if users:
        raise AdminStoreError(
            "People are still on this plan. Move them to another plan first, or hide the plan "
            "(turn off “Show on pricing page” and “Available to buy”) instead of deleting it.", 409,
        )
    if not await store._delete("plans", {"key": f"eq.{key}"}):
        raise AdminStoreError("Plan not found.", 404)
    await load(force=True)


async def admin_reorder(keys: list[str]) -> None:
    for i, key in enumerate(keys):
        await store._update("plans", {"key": f"eq.{key}"}, {"sort_order": i})
    await load(force=True)
