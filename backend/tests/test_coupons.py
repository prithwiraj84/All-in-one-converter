"""Discount coupons: pricing rules, checkout (quote / create-order / free
redeem), fulfilment and the Admin Panel CRUD. Supabase and Razorpay are faked."""
import json as jsonlib
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.core import admin_store, coupons, supa
from app.main import app
from app.routers import payments

client = TestClient(app)
ADMIN = {"Authorization": "Bearer admin-token"}
USER = {"Authorization": "Bearer user-token"}
CID = "44444444-4444-4444-8444-444444444444"
NOW = datetime(2026, 11, 28, 12, tzinfo=timezone.utc)


def coupon(**kw) -> dict:
    base = {
        "id": CID, "code": "SAVE20", "description": "", "discount_type": "percent", "discount_value": 20,
        "max_discount": None, "plans": ["pro", "business"], "starts_at": None, "expires_at": None,
        "max_redemptions": None, "max_per_user": 1, "first_purchase_only": False, "allowed_emails": [],
        "auto_apply": False, "active": True,
    }
    return {**base, **kw}


# ── Pure rules ──────────────────────────────────────────────────────
def test_percent_discount_is_capped_and_rounded_to_rupees():
    assert coupons.discount_for(coupon(discount_value=15), 9900) == 1500  # 14.85 → ₹15
    assert coupons.discount_for(coupon(discount_value=50, max_discount=10000), 49900) == 10000
    assert coupons.discount_for(coupon(discount_type="fixed", discount_value=99999), 9900) == 9900


def test_final_amount_is_free_or_at_least_one_rupee():
    assert coupons.final_amount(9900, 9900) == 0
    assert coupons.final_amount(9900, 9850) == 100
    assert coupons.final_amount(9900, 2000) == 7900


@pytest.mark.parametrize(
    "kw,used_total,used_by_user,paid_before,message",
    [
        ({"active": False}, 0, 0, False, "isn't active"),
        ({"expires_at": "2026-11-01T00:00:00Z"}, 0, 0, False, "expired"),
        ({"starts_at": "2026-12-01T00:00:00Z"}, 0, 0, False, "isn't valid yet"),
        ({"max_redemptions": 5}, 5, 0, False, "usage limit"),
        ({"plans": ["business"]}, 0, 0, False, "only works for the Business plan"),
        ({"allowed_emails": ["vip@example.com"]}, 0, 0, False, "isn't available for your account"),
        ({"first_purchase_only": True}, 0, 0, True, "first-time purchases"),
        ({"max_per_user": 1}, 3, 1, False, "already used"),
    ],
)
def test_check_rejects_with_friendly_reason(kw, used_total, used_by_user, paid_before, message):
    with pytest.raises(coupons.CouponError, match=message):
        coupons.check(
            coupon(**kw), plan="pro", user_email="someone@example.com", used_total=used_total,
            used_by_user=used_by_user, has_paid_before=paid_before, now=NOW,
        )


def test_check_accepts_allowed_email_case_insensitively():
    coupons.check(
        coupon(allowed_emails=["someone@example.com"], max_per_user=None), plan="pro",
        user_email="SomeOne@Example.com", used_total=10, used_by_user=4, has_paid_before=True, now=NOW,
    )


def test_status_of():
    assert coupons.status_of(coupon(), 0, NOW) == "active"
    assert coupons.status_of(coupon(active=False), 0, NOW) == "paused"
    assert coupons.status_of(coupon(max_redemptions=2), 2, NOW) == "used_up"
    assert coupons.status_of(coupon(starts_at="2027-01-01T00:00:00Z"), 0, NOW) == "scheduled"


# ── Fake Supabase / Razorpay ────────────────────────────────────────
class Fake:
    def __init__(self):
        self.coupons: list[dict] = []
        self.redemptions: list[dict] = []
        self.payments: list[dict] = []
        self.calls: list[tuple] = []

    async def request(self, method, path, *, params=None, json=None, prefer=None, content=None,
                      content_type=None, headers=None):
        params = params or {}
        self.calls.append((method, path, params, json))
        body: object = []
        if path == "/rest/v1/coupons":
            if method == "GET":
                rows = self.coupons
                if "code" in params:
                    rows = [c for c in rows if f"eq.{c['code']}" == params["code"]]
                if "id" in params:
                    rows = [c for c in rows if f"eq.{c['id']}" == params["id"]]
                if params.get("auto_apply") == "eq.true":
                    plan = params["plans"][4:-1]
                    rows = [c for c in rows if c["auto_apply"] and c["active"] and plan in c["plans"]]
                body = rows
            elif method == "POST":
                if any(c["code"] == json["code"] for c in self.coupons):
                    from app.core.errors import AdminStoreError
                    raise AdminStoreError("duplicate key", 409)
                row = {**json, "id": CID if not self.coupons else "55555555-5555-4555-8555-555555555555"}
                self.coupons.append(row)
                body = [row]
            elif method == "PATCH":
                rows = [c for c in self.coupons if f"eq.{c['id']}" == params["id"]]
                for c in rows:
                    c.update(json)
                body = rows
            elif method == "DELETE":
                body = [c for c in self.coupons if f"eq.{c['id']}" == params["id"]]
                self.coupons = [c for c in self.coupons if c not in body]
        elif path == "/rest/v1/coupon_redemptions":
            if method == "POST":
                self.redemptions.append(json)
            else:
                want = params.get("coupon_id", "")
                if want.startswith("eq."):
                    body = [r for r in self.redemptions if f"eq.{r['coupon_id']}" == want]
                else:  # "not.is.null" or no filter
                    body = [r for r in self.redemptions if r.get("coupon_id")]
        elif path == "/rest/v1/payments":
            body = [p for p in self.payments if f"eq.{p['user_id']}" == params.get("user_id")]
        elif path == "/rest/v1/profiles":
            body = []
        return httpx.Response(200, content=jsonlib.dumps(body).encode())


@pytest.fixture
def fake(admin_env, monkeypatch):
    f = Fake()
    monkeypatch.setattr(admin_store, "_request", f.request)

    async def free_plan(*_a, **_k):
        return "free"

    monkeypatch.setattr(supa, "get_plan", free_plan)
    return f


@pytest.fixture
def razorpay(monkeypatch):
    monkeypatch.setattr(settings, "razorpay_key_id", "rzp_test_x")
    monkeypatch.setattr(settings, "razorpay_key_secret", "secret")
    orders: list[dict] = []

    async def rzp(method, path, **kw):
        orders.append(kw["json"])
        return {"id": "order_1"}

    monkeypatch.setattr(payments, "_rzp", rzp)
    return orders


# ── Checkout ────────────────────────────────────────────────────────
def test_quote_with_code(fake):
    fake.coupons.append(coupon())
    res = client.post("/api/payments/quote", json={"plan": "pro", "coupon": " save20 "}, headers=USER)
    assert res.status_code == 200, res.text
    q = res.json()
    assert (q["original_amount"], q["discount"], q["amount"], q["free"]) == (9900, 2000, 7900, False)
    assert q["coupon"]["code"] == "SAVE20" and q["coupon"]["label"] == "20% off"


def test_quote_with_unknown_code_explains(fake):
    res = client.post("/api/payments/quote", json={"plan": "pro", "coupon": "NOPE"}, headers=USER)
    assert res.status_code == 400
    assert "isn't valid" in res.json()["detail"]


def test_quote_auto_applies_best_coupon(fake):
    fake.coupons += [
        coupon(id="a1", code="AUTO10", discount_value=10, auto_apply=True),
        coupon(id="a2", code="AUTO30", discount_value=30, auto_apply=True),
        coupon(id="a3", code="VIPONLY", discount_value=90, auto_apply=True, allowed_emails=["vip@example.com"]),
    ]
    q = client.post("/api/payments/quote", json={"plan": "pro"}, headers=USER).json()
    assert q["coupon"]["code"] == "AUTO30" and q["coupon"]["auto_applied"] is True
    assert q["amount"] == 6900


def test_quote_requires_sign_in(fake):
    assert client.post("/api/payments/quote", json={"plan": "pro"}).status_code == 401


def test_create_order_charges_discounted_amount_and_notes_coupon(fake, razorpay):
    fake.coupons.append(coupon(discount_type="fixed", discount_value=5000))
    res = client.post("/api/payments/create-order", json={"plan": "pro", "coupon": "SAVE20"}, headers=USER)
    assert res.status_code == 200, res.text
    order = razorpay[0]
    assert order["amount"] == 4900
    assert order["notes"]["coupon_code"] == "SAVE20" and order["notes"]["discount"] == "5000"
    assert order["notes"]["original_amount"] == "9900"


def test_create_order_refuses_free_coupon(fake, razorpay):
    fake.coupons.append(coupon(discount_value=100))
    res = client.post("/api/payments/create-order", json={"plan": "pro", "coupon": "SAVE20"}, headers=USER)
    assert res.status_code == 400 and "activate it instead" in res.json()["detail"]
    assert razorpay == []


def test_free_coupon_activates_plan_once(fake, monkeypatch):
    fake.coupons.append(coupon(discount_value=100, max_per_user=None))
    ledger: set[str] = set()
    grants: list[tuple] = []

    async def record_payment(p):
        if p["payment_id"] in ledger:
            return False
        ledger.add(p["payment_id"])
        return True

    async def grant(user_id, plan, **kw):
        grants.append((user_id, plan))
        return "2026-12-28T00:00:00+00:00"

    async def get_pro_until(_uid):
        return "2026-12-28T00:00:00+00:00"

    monkeypatch.setattr(supa, "record_payment", record_payment)
    monkeypatch.setattr(supa, "get_pro_until", get_pro_until)
    monkeypatch.setattr(payments, "_grant_plan", grant)

    res = client.post("/api/payments/redeem", json={"plan": "pro", "coupon": "save20"}, headers=USER)
    assert res.status_code == 200, res.text
    assert grants == [("u-1", "pro")]
    red = fake.redemptions[0]
    assert (red["code"], red["final_amount"], red["discount_amount"]) == ("SAVE20", 0, 9900)
    assert red["payment_id"].startswith("coupon_")

    # A parallel / repeated request with the same use number hits the same ledger id.
    fake.redemptions.clear()
    res2 = client.post("/api/payments/redeem", json={"plan": "pro", "coupon": "SAVE20"}, headers=USER)
    assert res2.status_code == 409
    assert grants == [("u-1", "pro")]


def test_redeem_refuses_partial_discount(fake):
    fake.coupons.append(coupon())
    res = client.post("/api/payments/redeem", json={"plan": "pro", "coupon": "SAVE20"}, headers=USER)
    assert res.status_code == 400 and "continue to payment" in res.json()["detail"]


@pytest.mark.asyncio
async def test_paid_fulfilment_records_redemption(fake, monkeypatch):
    async def record_payment(_p):
        return True

    async def grant(*_a, **_k):
        return "2026-12-28T00:00:00+00:00"

    monkeypatch.setattr(supa, "record_payment", record_payment)
    monkeypatch.setattr(payments, "_grant_plan", grant)
    paid = {
        "payment_id": "pay_1", "order_id": "order_1", "user_id": "u-1", "plan": "pro", "amount": 7900,
        "currency": "INR", "paid_at": NOW, "coupon_id": CID, "coupon_code": "SAVE20",
        "original_amount": 9900, "discount": 2000,
    }
    await payments._fulfil(paid)
    assert fake.redemptions == [{
        "coupon_id": CID, "code": "SAVE20", "user_id": "u-1", "payment_id": "pay_1", "plan": "pro",
        "original_amount": 9900, "discount_amount": 2000, "final_amount": 7900, "currency": "INR",
    }]


# ── Admin CRUD ──────────────────────────────────────────────────────
NEW = {
    "code": "diwali-25", "description": "Festival sale", "discount_type": "percent", "discount_value": 25,
    "max_discount": 10000, "plans": ["business", "pro"], "expires_at": "2026-12-31T23:59:00",
    "max_redemptions": 100, "max_per_user": 1, "allowed_emails": [" A@Example.com ", "a@example.com"],
    "auto_apply": False, "active": True,
}


def test_admin_creates_coupon_normalised(fake):
    res = client.post("/api/admin/coupons", json=NEW, headers=ADMIN)
    assert res.status_code == 201, res.text
    row = fake.coupons[0]
    assert row["code"] == "DIWALI-25"
    assert row["plans"] == ["pro", "business"]
    assert row["allowed_emails"] == ["a@example.com"]
    assert row["expires_at"].startswith("2026-12-31T23:59:00") and row["expires_at"].endswith("+00:00")


def test_admin_duplicate_code_is_409(fake):
    client.post("/api/admin/coupons", json=NEW, headers=ADMIN)
    res = client.post("/api/admin/coupons", json=NEW, headers=ADMIN)
    assert res.status_code == 409 and "already exists" in res.json()["detail"]


@pytest.mark.parametrize(
    "patch,message",
    [
        ({"code": "a!"}, "letters, numbers"),
        ({"discount_value": 120}, "at most 100%"),
        ({"discount_type": "fixed", "discount_value": 50}, "at least ₹1"),
        ({"plans": []}, "at least one paid plan"),
        ({"plans": ["free"]}, "at least one paid plan"),
        ({"allowed_emails": ["nope"]}, "valid email"),
        ({"starts_at": "2027-01-02T00:00:00Z", "expires_at": "2027-01-01T00:00:00Z"}, "after the start"),
    ],
)
def test_admin_coupon_validation(fake, patch, message):
    res = client.post("/api/admin/coupons", json={**NEW, **patch}, headers=ADMIN)
    assert res.status_code == 422
    assert message in jsonlib.dumps(res.json(), ensure_ascii=False)
    assert fake.coupons == []


def test_admin_pause_keeps_other_settings(fake):
    fake.coupons.append(coupon(expires_at="2026-12-31T00:00:00+00:00", max_redemptions=50))
    res = client.patch(f"/api/admin/coupons/{CID}", json={"active": False}, headers=ADMIN)
    assert res.status_code == 200, res.text
    c = fake.coupons[0]
    assert c["active"] is False and c["max_redemptions"] == 50 and c["expires_at"].startswith("2026-12-31")


def test_admin_can_clear_end_date(fake):
    fake.coupons.append(coupon(expires_at="2026-12-31T00:00:00+00:00"))
    client.patch(f"/api/admin/coupons/{CID}", json={"expires_at": None}, headers=ADMIN)
    assert fake.coupons[0]["expires_at"] is None


def test_admin_list_includes_usage_stats(fake):
    fake.coupons.append(coupon(max_redemptions=2))
    fake.redemptions += [
        {"coupon_id": CID, "discount_amount": 2000, "final_amount": 7900},
        {"coupon_id": CID, "discount_amount": 2000, "final_amount": 7900},
    ]
    c = client.get("/api/admin/coupons", headers=ADMIN).json()["coupons"][0]
    assert (c["uses"], c["discount_total"], c["revenue"], c["status"]) == (2, 4000, 15800, "used_up")


def test_coupon_admin_is_admin_only(fake):
    assert client.get("/api/admin/coupons", headers=USER).status_code == 403
    assert client.post("/api/admin/coupons", json=NEW, headers=USER).status_code == 403
    assert fake.coupons == []


def test_delete_missing_coupon_is_404(fake):
    assert client.delete(f"/api/admin/coupons/{CID}", headers=ADMIN).status_code == 404
