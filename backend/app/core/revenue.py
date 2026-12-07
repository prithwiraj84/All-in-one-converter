"""Revenue reporting for Admin Panel → Revenue (and the Overview).

Plan revenue comes from the `payments` ledger (Razorpay, plus 100%-off coupon
activations at ₹0). Ad revenue comes from `ad_revenue`: entries an admin types
in for a day or a date range (spread evenly over those days), or daily rows
imported from the AdSense Management API when it's configured.

Days are counted in India Standard Time, so "today" matches the business day.
"""
from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone

import httpx

from app.config import settings
from app.core import admin_store as store, plans
from app.core.errors import AdminStoreError

logger = logging.getLogger("aio.revenue")

IST = timezone(timedelta(hours=5, minutes=30))
RANGES = {"7d": 7, "30d": 30, "90d": 90, "12m": 12}
_MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


def _ts(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def _day(value: str | None) -> date | None:
    ts = _ts(value)
    return ts.astimezone(IST).date() if ts else None


def _add_months(d: date, n: int) -> date:
    m = d.month - 1 + n
    return date(d.year + m // 12, m % 12 + 1, 1)


def window(range_key: str, today: date | None = None) -> dict:
    """Current and previous period, inclusive dates, plus the bucket keys."""
    today = today or datetime.now(IST).date()
    if range_key == "12m":
        start = _add_months(today.replace(day=1), -11)
        prev_start = _add_months(start, -12)
        buckets = [_add_months(start, i).strftime("%Y-%m") for i in range(12)]
        return {"start": start, "end": today, "prev_start": prev_start, "prev_end": start - timedelta(days=1),
                "granularity": "month", "buckets": buckets}
    days = RANGES.get(range_key, 30)
    start = today - timedelta(days=days - 1)
    return {"start": start, "end": today, "prev_start": start - timedelta(days=days),
            "prev_end": start - timedelta(days=1), "granularity": "day",
            "buckets": [(start + timedelta(days=i)).isoformat() for i in range(days)]}


def _bucket(d: date, granularity: str) -> str:
    return d.strftime("%Y-%m") if granularity == "month" else d.isoformat()


def bucket_label(key: str, granularity: str) -> str:
    if granularity == "month":
        y, m = key.split("-")
        return f"{_MONTHS[int(m) - 1]} {y[2:]}"
    d = date.fromisoformat(key)
    return f"{d.day} {_MONTHS[d.month - 1]}"


def spread_ads(entries: list[dict], start: date, end: date) -> dict[date, float]:
    """Per-day ad earnings inside [start, end], splitting range entries evenly."""
    out: dict[date, float] = {}
    for e in entries:
        s, t = date.fromisoformat(e["period_start"]), date.fromisoformat(e["period_end"])
        n = (t - s).days + 1
        per_day = int(e["amount"]) / n
        d = max(s, start)
        while d <= min(t, end):
            out[d] = out.get(d, 0.0) + per_day
            d += timedelta(days=1)
    return out


def _delta(cur: float, prev: float) -> dict:
    return {"value": cur, "previous": prev}


async def _safe_select(table: str, params: dict) -> list[dict]:
    try:
        return await store._select(table, params)
    except AdminStoreError as exc:
        if exc.http_status in (404, 503) or "re-run supabase/schema.sql" in exc.message:
            return []  # table not created yet
        raise


async def report(range_key: str = "30d", today: date | None = None) -> dict:
    await plans.load()
    w = window(range_key, today)
    g = w["granularity"]
    since = datetime.combine(w["prev_start"], datetime.min.time(), IST).isoformat()

    payments = await _safe_select(
        "payments",
        {"select": "id,order_id,user_id,plan,amount,currency,created_at", "created_at": f"gte.{since}",
         "order": "created_at.desc", "limit": "100000"},
    )
    profiles = await store._select("profiles", {"select": "id,created_at,plan,pro_until", "limit": "100000"})
    redemptions = await _safe_select(
        "coupon_redemptions",
        {"select": "code,user_id,payment_id,discount_amount,final_amount,created_at", "created_at": f"gte.{since}",
         "limit": "100000"},
    )
    ad_rows = await _safe_select(
        "ad_revenue",
        {"select": "id,period_start,period_end,amount,source", "period_end": f"gte.{w['prev_start'].isoformat()}",
         "period_start": f"lte.{w['end'].isoformat()}", "limit": "10000"},
    )

    def in_cur(d: date | None) -> bool:
        return bool(d) and w["start"] <= d <= w["end"]

    def in_prev(d: date | None) -> bool:
        return bool(d) and w["prev_start"] <= d <= w["prev_end"]

    # ── series (current period) ──
    series = {b: {"plans": {}, "ads": 0.0, "orders": 0} for b in w["buckets"]}
    by_plan: dict[str, dict] = {}
    cur = {"plan_rev": 0, "orders": 0, "free": 0, "payers": set()}
    prev = {"plan_rev": 0, "orders": 0, "free": 0, "payers": set()}
    cur_payers_ids: set[str] = set()
    for p in payments:
        d = _day(p.get("created_at"))
        amount = int(p.get("amount") or 0)
        bucket_state = cur if in_cur(d) else prev if in_prev(d) else None
        if bucket_state is None:
            continue
        if amount <= 0:
            bucket_state["free"] += 1
            continue
        bucket_state["plan_rev"] += amount
        bucket_state["orders"] += 1
        if p.get("user_id"):
            bucket_state["payers"].add(p["user_id"])
        if bucket_state is cur:
            key = _bucket(d, g)
            s = series[key]
            s["plans"][p["plan"]] = s["plans"].get(p["plan"], 0) + amount
            s["orders"] += 1
            bp = by_plan.setdefault(p["plan"], {"key": p["plan"], "name": plans.name(p["plan"]), "revenue": 0, "orders": 0})
            bp["revenue"] += amount
            bp["orders"] += 1
            if p.get("user_id"):
                cur_payers_ids.add(p["user_id"])

    ads_cur = spread_ads(ad_rows, w["start"], w["end"])
    ads_prev = spread_ads(ad_rows, w["prev_start"], w["prev_end"])
    for d, amount in ads_cur.items():
        series[_bucket(d, g)]["ads"] += amount
    ad_total, ad_prev_total = sum(ads_cur.values()), sum(ads_prev.values())

    # New paying customers: first ever paid payment falls in the period.
    first_paid: dict[str, date] = {}
    for p in payments:
        if int(p.get("amount") or 0) > 0 and p.get("user_id"):
            d = _day(p["created_at"])
            if d and (p["user_id"] not in first_paid or d < first_paid[p["user_id"]]):
                first_paid[p["user_id"]] = d
    paid_before: set[str] = set()
    if first_paid:
        older = await _safe_select(
            "payments",
            {"select": "user_id", "amount": "gt.0", "created_at": f"lt.{since}",
             "user_id": f"in.({','.join(sorted(first_paid))})", "limit": "100000"},
        )
        paid_before = {r["user_id"] for r in older if r.get("user_id")}
    new_cur = sum(1 for u, d in first_paid.items() if u not in paid_before and in_cur(d))
    new_prev = sum(1 for u, d in first_paid.items() if u not in paid_before and in_prev(d))

    # Sign-ups and free-to-paid conversion (of people who joined in the period).
    paid_users = {p["user_id"] for p in payments if int(p.get("amount") or 0) > 0 and p.get("user_id")} | paid_before
    signups_cur = [u for u in profiles if in_cur(_day(u.get("created_at")))]
    signups_prev = [u for u in profiles if in_prev(_day(u.get("created_at")))]
    conv_cur = sum(1 for u in signups_cur if u["id"] in paid_users)
    conv_prev = sum(1 for u in signups_prev if u["id"] in paid_users)
    signup_series = {b: 0 for b in w["buckets"]}
    for u in signups_cur:
        signup_series[_bucket(_day(u["created_at"]), g)] += 1

    now = datetime.now(timezone.utc)
    paying_now = 0
    for u in profiles:
        if (u.get("plan") or plans.FREE) != plans.FREE:
            until = _ts(u.get("pro_until"))
            if not until or until > now:
                paying_now += 1

    # Coupons used in the period.
    coupons: dict[str, dict] = {}
    disc_cur = disc_prev = 0
    for r in redemptions:
        d = _day(r.get("created_at"))
        if in_prev(d):
            disc_prev += int(r.get("discount_amount") or 0)
        if not in_cur(d):
            continue
        disc_cur += int(r.get("discount_amount") or 0)
        c = coupons.setdefault(r["code"], {"code": r["code"], "uses": 0, "revenue": 0, "discount": 0})
        c["uses"] += 1
        c["revenue"] += int(r.get("final_amount") or 0)
        c["discount"] += int(r.get("discount_amount") or 0)

    recent = [p for p in payments if in_cur(_day(p.get("created_at")))][:8]
    recent = await store._with_emails([dict(p) for p in recent])

    def rate(conv: int, signups: int) -> float:
        return conv / signups if signups else 0.0

    plan_keys = [p["key"] for p in plans.ordered()]
    extra = sorted({k for s in series.values() for k in s["plans"]} - set(plan_keys))
    return {
        "range": range_key if range_key in RANGES else "30d",
        "granularity": g,
        "currency": settings.razorpay_currency,
        "start": w["start"].isoformat(),
        "end": w["end"].isoformat(),
        "plans": [{"key": k, "name": plans.name(k)} for k in plan_keys + extra],
        "series": [
            {"key": b, "label": bucket_label(b, g), "plans": s["plans"], "ads": round(s["ads"]),
             "orders": s["orders"], "signups": signup_series[b]}
            for b, s in series.items()
        ],
        "kpis": {
            "revenue": _delta(cur["plan_rev"] + round(ad_total), prev["plan_rev"] + round(ad_prev_total)),
            "plan_revenue": _delta(cur["plan_rev"], prev["plan_rev"]),
            "ad_revenue": _delta(round(ad_total), round(ad_prev_total)),
            "orders": _delta(cur["orders"], prev["orders"]),
            "avg_order": _delta(
                round(cur["plan_rev"] / cur["orders"]) if cur["orders"] else 0,
                round(prev["plan_rev"] / prev["orders"]) if prev["orders"] else 0,
            ),
            "new_customers": _delta(new_cur, new_prev),
            "signups": _delta(len(signups_cur), len(signups_prev)),
            "conversion_rate": _delta(rate(conv_cur, len(signups_cur)), rate(conv_prev, len(signups_prev))),
            "discount": _delta(disc_cur, disc_prev),
            "free_activations": _delta(cur["free"], prev["free"]),
        },
        "funnel": {"signups": len(signups_cur), "paid": conv_cur},
        "customers": {"total_users": len(profiles), "paying_now": paying_now,
                      "rate": paying_now / len(profiles) if profiles else 0.0},
        "by_plan": sorted(by_plan.values(), key=lambda b: -b["revenue"]),
        "coupons": sorted(coupons.values(), key=lambda c: -c["revenue"]),
        "recent": recent,
        "ads": {"adsense_api": settings.adsense_api_enabled, "entries": len(ad_rows)},
    }


# ── Ad revenue entries ──────────────────────────────────────────────
async def ad_list(limit: int = 500) -> list[dict]:
    return await store._select(
        "ad_revenue",
        {"select": "id,period_start,period_end,amount,currency,source,note,created_at",
         "order": "period_start.desc", "limit": str(limit)},
    )


async def ad_create(row: dict) -> dict:
    resp = await store._request(
        "POST", "/rest/v1/ad_revenue", json={**row, "source": "manual", "currency": settings.razorpay_currency},
        prefer="return=representation",
    )
    return resp.json()[0]


async def ad_update(entry_id: str, row: dict) -> dict:
    rows = await store._update("ad_revenue", {"id": f"eq.{entry_id}", "source": "eq.manual"}, row)
    if not rows:
        raise AdminStoreError("Entry not found (imported AdSense rows can't be edited).", 404)
    return rows[0]


async def ad_delete(entry_id: str) -> int:
    return await store._delete("ad_revenue", {"id": f"eq.{entry_id}"})


async def last_adsense_sync() -> str | None:
    rows = await _safe_select(
        "ad_revenue", {"select": "created_at", "source": "eq.adsense", "order": "created_at.desc", "limit": "1"}
    )
    return rows[0]["created_at"] if rows else None


# ── AdSense Management API import (optional) ────────────────────────
def _account() -> str:
    raw = (settings.adsense_account_id or "").strip()
    raw = raw.removeprefix("accounts/").removeprefix("ca-")
    return f"accounts/{raw}"


async def _google_token(client: httpx.AsyncClient) -> str:
    resp = await client.post(
        "https://oauth2.googleapis.com/token",
        data={
            "client_id": settings.google_oauth_client_id,
            "client_secret": settings.google_oauth_client_secret,
            "refresh_token": settings.adsense_refresh_token,
            "grant_type": "refresh_token",
        },
    )
    if resp.status_code >= 400:
        raise AdminStoreError("Google rejected the AdSense credentials — check the refresh token.", 502)
    return resp.json()["access_token"]


def parse_adsense_report(body: dict) -> list[tuple[date, int]]:
    """[(day, paise)] from a reports:generate response (DATE × ESTIMATED_EARNINGS)."""
    out: list[tuple[date, int]] = []
    for row in body.get("rows") or []:
        cells = row.get("cells") or []
        if len(cells) < 2:
            continue
        try:
            out.append((date.fromisoformat(cells[0]["value"]), round(float(cells[1]["value"]) * 100)))
        except (KeyError, ValueError):
            continue
    return out


async def sync_adsense(days: int = 90) -> int:
    """Replace the imported AdSense days in the last `days` days. Returns rows written."""
    if not settings.adsense_api_enabled:
        raise AdminStoreError("AdSense isn't connected. Add the ADSENSE_* settings on the backend (see DEPLOYMENT.md).", 400)
    end = datetime.now(IST).date()
    start = end - timedelta(days=days - 1)
    async with httpx.AsyncClient(timeout=30) as client:
        token = await _google_token(client)
        resp = await client.get(
            f"https://adsense.googleapis.com/v2/{_account()}/reports:generate",
            headers={"Authorization": f"Bearer {token}"},
            params={
                "dateRange": "CUSTOM",
                "startDate.year": start.year, "startDate.month": start.month, "startDate.day": start.day,
                "endDate.year": end.year, "endDate.month": end.month, "endDate.day": end.day,
                "metrics": "ESTIMATED_EARNINGS", "dimensions": "DATE",
                "currencyCode": settings.razorpay_currency,
                "reportingTimeZone": "ACCOUNT_TIME_ZONE",
            },
        )
    if resp.status_code >= 400:
        logger.warning("adsense report failed: %s %s", resp.status_code, resp.text[:300])
        raise AdminStoreError(f"AdSense returned an error ({resp.status_code}). Check the account ID and API access.", 502)
    rows = parse_adsense_report(resp.json())
    await store._delete(
        "ad_revenue",
        {"source": "eq.adsense", "period_start": f"gte.{start.isoformat()}", "period_end": f"lte.{end.isoformat()}"},
    )
    if rows:
        await store._request(
            "POST", "/rest/v1/ad_revenue",
            json=[
                {"period_start": d.isoformat(), "period_end": d.isoformat(), "amount": amount,
                 "currency": settings.razorpay_currency, "source": "adsense", "note": "Imported from AdSense"}
                for d, amount in rows
            ],
            prefer="return=minimal",
        )
    return len(rows)
