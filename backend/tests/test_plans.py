"""Editable plans: the catalog, limits that follow it, checkout and admin CRUD."""
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.core import admin_store, email, plans, quota, supa
from app.main import app
from app.routers import payments
from tests.fake_rest import FakeRest

client = TestClient(app)
ADMIN = {"Authorization": "Bearer admin-token"}
USER = {"Authorization": "Bearer user-token"}


def plan_row(**kw) -> dict:
    base = {
        "key": "starter", "name": "Starter", "description": "Small jobs", "price": 4900, "period_days": 30,
        "max_file_mb": 50, "storage_mb": 500, "daily_tasks": 20, "retention_minutes": 180,
        "show_ads": False, "api_access": False, "team_access": False, "features": ["Up to 50 MB"],
        "cta": "Get Starter", "badge": "", "visible": True, "purchasable": True, "sort_order": 1,
    }
    return {**base, **kw}


@pytest.fixture
def db(admin_env, monkeypatch):
    rows = [plans.normalize(p) for p in plans.default_plans()] + [plan_row()]
    f = FakeRest({"plans": rows, "profiles": []}, unique={"plans": "key"})
    monkeypatch.setattr(admin_store, "_request", f.request)

    async def plan_of(_uid):
        return "free"

    monkeypatch.setattr(supa, "get_plan", plan_of)
    return f


# ── Catalog ─────────────────────────────────────────────────────────
@pytest.mark.asyncio
async def test_built_in_plans_when_supabase_is_unavailable(monkeypatch):
    monkeypatch.setattr(supa, "is_configured", lambda: False)
    cat = await plans.load()
    assert list(cat) == ["free", "pro", "business"]
    assert plans.price("pro") == settings.razorpay_pro_amount
    assert plans.price("free") is None  # nothing to buy
    assert quota.plan_limits("free").daily_tasks == 5


@pytest.mark.asyncio
async def test_empty_table_is_seeded_once(admin_env, monkeypatch):
    f = FakeRest({"plans": []}, unique={"plans": "key"})
    monkeypatch.setattr(admin_store, "_request", f.request)
    cat = await plans.load()
    assert list(cat) == ["free", "pro", "business"]
    seed = f.find("POST", "/rest/v1/plans")
    assert len(seed) == 1 and [p["key"] for p in seed[0][3]] == ["free", "pro", "business"]


@pytest.mark.asyncio
async def test_limits_follow_the_catalog(db):
    await plans.load()
    lim = quota.plan_limits("starter")
    assert (lim.label, lim.max_file_bytes, lim.storage_bytes, lim.daily_tasks) == (
        "Starter", 50 * 1024 * 1024, 500 * 1024 * 1024, 20,
    )
    assert quota.retention_minutes_for("starter") == 180
    assert quota.plan_limits("ghost").label == "Free"  # unknown plan → Free
    assert plans.has("business", "api_access") and not plans.has("starter", "api_access")
    assert plans.paid_keys() == ["starter", "pro", "business"] or set(plans.paid_keys()) == {"starter", "pro", "business"}


@pytest.mark.asyncio
async def test_email_perks_use_real_limits(db):
    await plans.load()
    perks = [p[1] for p in email._perk_items("starter")]
    assert "20 conversions a day" in perks and "Files up to 50 MB" in perks and "Files kept 3 hours" in perks


# ── Checkout ────────────────────────────────────────────────────────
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


def test_checkout_sells_a_custom_plan_at_its_price(db, razorpay):
    res = client.post("/api/payments/create-order", json={"plan": "starter"}, headers=USER)
    assert res.status_code == 200, res.text
    assert razorpay[0]["amount"] == 4900 and razorpay[0]["notes"]["plan"] == "starter"


def test_checkout_refuses_plans_not_for_sale(db, razorpay):
    db.tables["plans"][-1]["purchasable"] = False
    res = client.post("/api/payments/create-order", json={"plan": "starter"}, headers=USER)
    assert res.status_code == 400 and "isn't available" in res.json()["detail"]
    assert client.post("/api/payments/create-order", json={"plan": "free"}, headers=USER).status_code == 400


def test_checkout_wont_sell_a_cheaper_plan_over_a_pricier_one(db, razorpay, monkeypatch):
    async def on_business(_uid):
        return "business"

    monkeypatch.setattr(supa, "get_plan", on_business)
    res = client.post("/api/payments/create-order", json={"plan": "pro"}, headers=USER)
    assert res.status_code == 400 and "already on Business" in res.json()["detail"]


def test_payment_config_lists_plans_on_sale(db):
    cfg = client.get("/api/payments/config").json()
    assert set(cfg["plans"]) == {"starter", "pro", "business"}
    assert cfg["plans"]["starter"] == {"name": "Starter", "amount": 4900, "period_days": 30}


# ── Admin CRUD ──────────────────────────────────────────────────────
NEW = {
    "key": "Agency", "name": "Agency", "price": 99900, "period_days": 365, "max_file_mb": 10240,
    "storage_mb": 102400, "daily_tasks": None, "retention_minutes": 2880, "api_access": True,
    "team_access": True, "features": ["  Everything in Business ", "", "Yearly billing"], "badge": "Best value",
}


def test_admin_lists_plans_with_subscriber_counts(db):
    db.tables["profiles"] = [
        {"id": "a", "plan": "pro", "pro_until": "2099-01-01T00:00:00Z"},
        {"id": "b", "plan": "pro", "pro_until": "2000-01-01T00:00:00Z"},  # lapsed → free
        {"id": "c", "plan": "free", "pro_until": None},
    ]
    res = client.get("/api/admin/plans", headers=ADMIN)
    assert res.status_code == 200, res.text
    counts = {p["key"]: p["subscribers"] for p in res.json()["plans"]}
    assert counts["pro"] == 1 and counts["free"] == 2 and counts["starter"] == 0


def test_admin_creates_plan(db):
    res = client.post("/api/admin/plans", json=NEW, headers=ADMIN)
    assert res.status_code == 201, res.text
    row = db.tables["plans"][-1]
    assert row["key"] == "agency" and row["features"] == ["Everything in Business", "Yearly billing"]
    assert row["purchasable"] is True


@pytest.mark.parametrize(
    "patch,message",
    [
        ({"key": "1bad"}, "Plan ID"),
        ({"price": 50}, "at least ₹1"),
        ({"retention_minutes": 1}, "greater than or equal to 5"),
        ({"features": ["x" * 81]}, "80 characters"),
        ({"key": "pro"}, "already exists"),
    ],
)
def test_admin_plan_validation(db, patch, message):
    res = client.post("/api/admin/plans", json={**NEW, **patch}, headers=ADMIN)
    assert res.status_code in (409, 422), res.text
    assert message in res.text


def test_free_price_plan_cannot_be_sold(db):
    res = client.post("/api/admin/plans", json={**NEW, "key": "partner", "price": 0}, headers=ADMIN)
    assert res.status_code == 201
    assert db.tables["plans"][-1]["purchasable"] is False


def test_admin_partial_update_keeps_other_settings(db):
    res = client.patch("/api/admin/plans/pro", json={"price": 14900, "daily_tasks": 200}, headers=ADMIN)
    assert res.status_code == 200, res.text
    pro = next(p for p in db.tables["plans"] if p["key"] == "pro")
    assert (pro["price"], pro["daily_tasks"], pro["max_file_mb"]) == (14900, 200, 1024)


def test_free_plan_must_stay_free(db):
    res = client.patch("/api/admin/plans/free", json={"price": 1000}, headers=ADMIN)
    assert res.status_code == 400


def test_delete_rules(db):
    assert client.delete("/api/admin/plans/free", headers=ADMIN).status_code == 400
    db.tables["profiles"] = [{"id": "x", "plan": "starter"}]
    res = client.delete("/api/admin/plans/starter", headers=ADMIN)
    assert res.status_code == 409 and "Move them" in res.json()["detail"]
    db.tables["profiles"] = []
    assert client.delete("/api/admin/plans/starter", headers=ADMIN).status_code == 200
    assert all(p["key"] != "starter" for p in db.tables["plans"])


def test_reorder_needs_every_plan(db):
    assert client.post("/api/admin/plans/reorder", json={"keys": ["pro", "free"]}, headers=ADMIN).status_code == 400
    res = client.post(
        "/api/admin/plans/reorder", json={"keys": ["free", "starter", "business", "pro"]}, headers=ADMIN
    )
    assert res.status_code == 200
    order = {p["key"]: p["sort_order"] for p in db.tables["plans"]}
    assert order == {"free": 0, "starter": 1, "business": 2, "pro": 3}


def test_plans_admin_only(db):
    assert client.get("/api/admin/plans", headers=USER).status_code == 403
    assert client.post("/api/admin/plans", json=NEW, headers=USER).status_code == 403


def test_users_can_be_put_on_custom_plans(db):
    db.tables["profiles"] = [{"id": "22222222-2222-4222-8222-222222222222", "plan": "free", "email": "x@y.co"}]
    db.tables["subscriptions"] = []
    res = client.patch(
        "/api/admin/users/22222222-2222-4222-8222-222222222222", json={"plan": "starter"}, headers=ADMIN
    )
    assert res.status_code == 200, res.text
    assert db.tables["profiles"][0]["plan"] == "starter"
    assert client.patch(
        "/api/admin/users/22222222-2222-4222-8222-222222222222", json={"plan": "ghost"}, headers=ADMIN
    ).status_code == 422
