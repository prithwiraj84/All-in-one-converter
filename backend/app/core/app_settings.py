"""Admin-editable settings stored in the `app_settings` table (backend only).

  billing    seller details printed on invoices (legal name, address, GSTIN…)
  referrals  the invite-a-friend reward rules
  students   the student-verification rules

Cached for a minute; `save` refreshes the cache straight away.
"""
from __future__ import annotations

import copy
import time
from datetime import datetime, timezone

from app.core import admin_store as store
from app.core.errors import AdminStoreError

# Academic email endings accepted for the student discount (admins can edit).
DEFAULT_STUDENT_DOMAINS = [
    ".edu", ".ac.in", ".edu.in", ".res.in", ".ac.uk", ".edu.au", ".ac.nz", ".edu.sg", ".ac.jp",
    ".edu.cn", ".ac.za", ".ac.bd", ".edu.bd", ".edu.pk", ".edu.np", ".ac.lk", ".edu.my", ".ac.id",
    ".edu.ph", ".ac.ae", ".edu.sa", ".ac.ke",
]

DEFAULTS: dict[str, dict] = {
    "billing": {
        "legal_name": "",
        "address": "",
        "state": "",            # GST state code, e.g. "19" (West Bengal)
        "gstin": "",
        "pan": "",
        "sac": "",
        "gst_rate": 18.0,
        "invoice_prefix": "INV",
        "email": "",
        "phone": "",
    },
    "referrals": {
        "enabled": False,
        "reward_plan": "pro",
        "friend_days": 7,
        "referrer_days": 7,
        "trigger": "signup",     # "signup" (friend verifies email) or "purchase" (friend's first payment)
        "monthly_cap": 10,       # rewards a referrer can earn per 30 days
        "max_account_age_hours": 72,
    },
    "students": {
        "enabled": False,
        "domains": DEFAULT_STUDENT_DOMAINS,
        "valid_months": 12,
        # Plan given free while verified ("" = none, only "students only" coupons).
        "free_plan": "pro",
    },
}

_cache: dict[str, tuple[float, dict]] = {}
_TTL = 60


def reset() -> None:
    _cache.clear()


def merged(key: str, stored: dict | None) -> dict:
    out = copy.deepcopy(DEFAULTS[key])
    for k, v in (stored or {}).items():
        if k in out and v is not None:
            out[k] = v
    return out


async def get(key: str) -> dict:
    hit = _cache.get(key)
    if hit and time.monotonic() - hit[0] < _TTL:
        return copy.deepcopy(hit[1])
    try:
        rows = await store._select("app_settings", {"key": f"eq.{key}", "select": "value", "limit": "1"})
        value = merged(key, rows[0]["value"] if rows else None)
    except AdminStoreError:
        value = merged(key, None)  # table not created yet → defaults (features off)
    _cache[key] = (time.monotonic(), value)
    return copy.deepcopy(value)


async def save(key: str, value: dict) -> dict:
    clean = merged(key, value)
    await store._request(
        "POST", "/rest/v1/app_settings",
        params={"on_conflict": "key"},
        json={"key": key, "value": clean, "updated_at": datetime.now(timezone.utc).isoformat()},
        prefer="resolution=merge-duplicates,return=minimal",
    )
    _cache[key] = (time.monotonic(), clean)
    return copy.deepcopy(clean)
