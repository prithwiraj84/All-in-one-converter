"""Revenue report, ad revenue entries and the AdSense import."""
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.core import admin_store, revenue
from app.main import app
from tests.fake_rest import FakeRest

client = TestClient(app)
ADMIN = {"Authorization": "Bearer admin-token"}
USER = {"Authorization": "Bearer user-token"}
TODAY = date(2026, 12, 7)


def test_windows():
    w = revenue.window("7d", TODAY)
    assert (w["start"], w["end"], w["prev_start"], w["prev_end"]) == (
        date(2026, 12, 1), TODAY, date(2026, 11, 24), date(2026, 11, 30),
    )
    assert len(w["buckets"]) == 7 and w["buckets"][-1] == "2026-12-07"
    m = revenue.window("12m", TODAY)
    assert m["buckets"][0] == "2026-01" and m["buckets"][-1] == "2026-12" and m["granularity"] == "month"
    assert revenue.bucket_label("2026-12-07", "day") == "7 Dec" and revenue.bucket_label("2026-01", "month") == "Jan 26"


def test_range_entries_are_spread_evenly():
    out = revenue.spread_ads(
        [{"period_start": "2026-11-29", "period_end": "2026-12-02", "amount": 4000}], date(2026, 12, 1), TODAY
    )
    assert out == {date(2026, 12, 1): 1000.0, date(2026, 12, 2): 1000.0}


@pytest.fixture
def db(admin_env, monkeypatch):
    f = FakeRest({
        "plans": [],
        "payments": [
            # 7 Dec 01:30 IST (still 6 Dec in UTC) → counts on 7 Dec
            {"id": "pay_1", "order_id": "o1", "user_id": "u1", "plan": "pro", "amount": 9900, "currency": "INR",
             "created_at": "2026-12-06T20:00:00Z"},
            {"id": "pay_2", "order_id": "o2", "user_id": "u2", "plan": "business", "amount": 39900, "currency": "INR",
             "created_at": "2026-12-03T10:00:00Z"},
            {"id": "coupon_x", "order_id": "coupon:FREE", "user_id": "u3", "plan": "pro", "amount": 0,
             "currency": "INR", "created_at": "2026-12-04T10:00:00Z"},
            # previous period, and u1's earlier purchase (so u1 isn't new)
            {"id": "pay_0", "order_id": "o0", "user_id": "u1", "plan": "pro", "amount": 9900, "currency": "INR",
             "created_at": "2026-11-25T10:00:00Z"},
        ],
        "profiles": [
            {"id": "u1", "email": "a@x.co", "created_at": "2026-11-20T00:00:00Z", "plan": "pro", "pro_until": "2099-01-01T00:00:00Z"},
            {"id": "u2", "email": "b@x.co", "created_at": "2026-12-02T00:00:00Z", "plan": "business", "pro_until": "2099-01-01T00:00:00Z"},
            {"id": "u3", "email": "c@x.co", "created_at": "2026-12-04T00:00:00Z", "plan": "pro", "pro_until": "2000-01-01T00:00:00Z"},
            {"id": "u4", "email": "d@x.co", "created_at": "2026-12-05T00:00:00Z", "plan": "free", "pro_until": None},
        ],
        "coupon_redemptions": [
            {"code": "SAVE20", "user_id": "u2", "payment_id": "pay_2", "discount_amount": 10000, "final_amount": 39900,
             "created_at": "2026-12-03T10:00:00Z"},
            {"code": "FREE", "user_id": "u3", "payment_id": "coupon_x", "discount_amount": 9900, "final_amount": 0,
             "created_at": "2026-12-04T10:00:00Z"},
        ],
        "ad_revenue": [
            {"id": "a1", "period_start": "2026-12-01", "period_end": "2026-12-07", "amount": 7000, "source": "manual"},
            {"id": "a2", "period_start": "2026-11-24", "period_end": "2026-11-24", "amount": 500, "source": "manual"},
        ],
    })
    monkeypatch.setattr(admin_store, "_request", f.request)
    return f


@pytest.mark.asyncio
async def test_report_numbers(db):
    r = await revenue.report("7d", today=TODAY)
    k = r["kpis"]
    assert k["plan_revenue"] == {"value": 49800, "previous": 9900}
    assert k["ad_revenue"] == {"value": 7000, "previous": 500}
    assert k["revenue"]["value"] == 56800
    assert k["orders"]["value"] == 2 and k["avg_order"]["value"] == 24900
    assert k["new_customers"] == {"value": 1, "previous": 1}  # u2 now; u1 last period
    assert k["signups"]["value"] == 3 and k["free_activations"]["value"] == 1
    # u2, u3, u4 joined this week; only u2 paid (u3 used a free coupon)
    assert k["conversion_rate"]["value"] == pytest.approx(1 / 3)
    assert k["discount"]["value"] == 19900
    assert r["customers"] == {"total_users": 4, "paying_now": 2, "rate": 0.5}

    last = r["series"][-1]
    assert last["key"] == "2026-12-07" and last["plans"] == {"pro": 9900} and last["ads"] == 1000
    assert sum(s["ads"] for s in r["series"]) == 7000
    assert {c["code"]: (c["uses"], c["revenue"], c["discount"]) for c in r["coupons"]} == {
        "SAVE20": (1, 39900, 10000), "FREE": (1, 0, 9900),
    }
    assert [b["key"] for b in r["by_plan"]] == ["business", "pro"]
    assert r["recent"][0]["user_email"] == "a@x.co"


@pytest.mark.asyncio
async def test_report_without_optional_tables(db):
    db.missing |= {"ad_revenue", "coupon_redemptions"}
    r = await revenue.report("30d", today=TODAY)
    assert r["kpis"]["ad_revenue"]["value"] == 0 and r["coupons"] == []


def test_revenue_endpoint_is_admin_only(db):
    assert client.get("/api/admin/revenue", headers=USER).status_code == 403
    res = client.get("/api/admin/revenue?range=12m", headers=ADMIN)
    assert res.status_code == 200, res.text
    assert len(res.json()["series"]) == 12


def test_ad_revenue_entries(db):
    res = client.post(
        "/api/admin/ad-revenue",
        json={"period_start": "2026-11-01", "period_end": "2026-11-30", "amount": 123400, "note": " AdSense Nov "},
        headers=ADMIN,
    )
    assert res.status_code == 201, res.text
    row = db.tables["ad_revenue"][-1]
    assert (row["source"], row["amount"], row["note"]) == ("manual", 123400, "AdSense Nov")
    bad = client.post(
        "/api/admin/ad-revenue", json={"period_start": "2026-11-30", "period_end": "2026-11-01", "amount": 1},
        headers=ADMIN,
    )
    assert bad.status_code == 422


def test_adsense_sync_needs_settings(db):
    res = client.post("/api/admin/ad-revenue/sync", headers=ADMIN)
    assert res.status_code == 400 and "isn't connected" in res.json()["detail"]


def test_parse_adsense_report():
    body = {
        "headers": [{"name": "DATE"}, {"name": "ESTIMATED_EARNINGS", "currencyCode": "INR"}],
        "rows": [{"cells": [{"value": "2026-12-01"}, {"value": "12.34"}]}, {"cells": [{"value": "bad"}]}],
    }
    assert revenue.parse_adsense_report(body) == [(date(2026, 12, 1), 1234)]


@pytest.mark.asyncio
async def test_adsense_sync_replaces_imported_days(db, monkeypatch):
    for k, v in {"adsense_account_id": "ca-pub-123", "google_oauth_client_id": "id",
                 "google_oauth_client_secret": "s", "adsense_refresh_token": "r"}.items():
        monkeypatch.setattr(settings, k, v)
    seen = {}

    class Resp:
        def __init__(self, code, body):
            self.status_code, self._body, self.text = code, body, ""

        def json(self):
            return self._body

    class Client:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def post(self, url, data=None):
            return Resp(200, {"access_token": "tok"})

        async def get(self, url, headers=None, params=None):
            seen["url"] = url
            return Resp(200, {"rows": [{"cells": [{"value": "2026-12-05"}, {"value": "20.00"}]}]})

    monkeypatch.setattr(revenue.httpx, "AsyncClient", Client)
    db.tables["ad_revenue"].append(
        {"id": "old", "period_start": "2026-12-05", "period_end": "2026-12-05", "amount": 1, "source": "adsense"}
    )
    assert await revenue.sync_adsense(days=30) == 1
    assert seen["url"].endswith("/v2/accounts/pub-123/reports:generate")
    imported = [r for r in db.tables["ad_revenue"] if r["source"] == "adsense"]
    assert [(r["period_start"], r["amount"]) for r in imported] == [("2026-12-05", 2000)]
