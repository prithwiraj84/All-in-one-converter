"""Invoices, student verification, referrals, share links, URL import, tool
feedback, auto-renew subscriptions and 'file ready' emails."""
import hashlib
import hmac
import json as jsonlib
import time
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.core import admin_store, app_settings, email, invoices, notify, plans, referrals, shares, students, supa, url_import
from app.main import app
from app.routers import payments
from tests.conftest import ADMIN_ID
from tests.fake_rest import FakeRest

client = TestClient(app)
ADMIN = {"Authorization": "Bearer admin-token"}
USER = {"Authorization": "Bearer user-token"}
NOW = datetime.now(timezone.utc)
SOON = (NOW + timedelta(hours=10)).isoformat()


def iso(**delta) -> str:
    return (NOW + timedelta(**delta)).isoformat()


@pytest.fixture
def db(admin_env, monkeypatch):
    f = FakeRest(
        {
            "plans": [plans.normalize(p) for p in plans.default_plans()],
            "profiles": [
                {"id": "u-1", "email": "someone@example.com", "name": "Some One", "plan": "free", "pro_until": None,
                 "created_at": iso(hours=-2), "billing": {}, "notify_email": True, "referral_code": None,
                 "student_email": None, "student_until": None},
                {"id": "u-ref", "email": "ref@example.com", "name": "Referrer", "plan": "free", "pro_until": None,
                 "created_at": iso(days=-60), "billing": {}, "referral_code": "FRIEND22"},
                {"id": ADMIN_ID, "email": "boss@example.com", "plan": "free", "created_at": iso(days=-300), "billing": {}},
            ],
            "app_settings": [], "payments": [], "invoices": [], "referrals": [], "subscriptions": [],
            "student_verifications": [], "share_links": [], "files": [], "tool_feedback": [], "razorpay_plans": [],
            "coupons": [], "coupon_redemptions": [],
        },
        unique={"plans": "key", "referrals": "referred_id", "razorpay_plans": "key", "invoices": "payment_id"},
    )
    monkeypatch.setattr(admin_store, "_request", f.request)
    return f


async def configure(key: str, **values):
    await app_settings.save(key, {**app_settings.DEFAULTS[key], **values})


def profile(db, uid):
    return next(p for p in db.tables["profiles"] if p["id"] == uid)


# ── Invoices ────────────────────────────────────────────────────────
SELLER = {"legal_name": "Prithwiraj Das", "address": "Kolkata", "state": "19", "gstin": "19AAGCB7383J1Z5"}


def test_gstin_and_state_checks():
    assert invoices.gstin_valid("27AAPFU0939F1ZV") and not invoices.gstin_valid("27AAPFU0939F1ZW")
    assert not invoices.gstin_valid("99AAPFU0939F1ZV")  # unknown state code


@pytest.mark.asyncio
async def test_no_invoice_until_seller_details_exist(db):
    assert await invoices.create_for_payment({"id": "pay_1", "user_id": "u-1", "plan": "pro", "amount": 9900}) is None


@pytest.mark.asyncio
async def test_invoices_are_numbered_and_split_gst(db):
    await configure("billing", **SELLER, sac="998314", invoice_prefix="AIO")
    profile(db, "u-1")["billing"] = {"name": "Riya", "state": "27"}  # other state → IGST
    a = await invoices.create_for_payment({"id": "pay_1", "user_id": "u-1", "plan": "pro", "amount": 9900, "currency": "INR"})
    b = await invoices.create_for_payment({"id": "pay_2", "user_id": "u-1", "plan": "pro", "amount": 9900, "currency": "INR"})
    again = await invoices.create_for_payment({"id": "pay_1", "user_id": "u-1", "plan": "pro", "amount": 9900})
    fy = invoices.financial_year(datetime.now(timezone.utc))
    assert (a["number"], b["number"], again["number"]) == (f"AIO/{fy}/0001", f"AIO/{fy}/0002", f"AIO/{fy}/0001")
    assert (a["taxable"], a["igst"], a["cgst"]) == (8390, 1510, 0)
    assert invoices.render_pdf(a)[:4] == b"%PDF"


def test_customer_invoice_download(db):
    import asyncio

    asyncio.run(configure("billing", **SELLER, sac="998314"))
    db.tables["payments"] = [
        {"id": "pay_mine", "order_id": "o", "user_id": "u-1", "plan": "pro", "amount": 9900, "currency": "INR", "created_at": iso()},
        {"id": "pay_other", "order_id": "o", "user_id": "u-ref", "plan": "pro", "amount": 9900, "currency": "INR", "created_at": iso()},
    ]
    listed = client.get("/api/me/invoices", headers=USER).json()
    assert [i["id"] for i in listed["invoices"]] == ["pay_mine"] and listed["invoices"][0]["invoice_number"]
    pdf = client.get("/api/me/invoices/pay_mine/pdf", headers=USER)
    assert pdf.status_code == 200 and pdf.headers["content-type"] == "application/pdf"
    assert client.get("/api/me/invoices/pay_other/pdf", headers=USER).status_code == 404


@pytest.mark.parametrize(
    "body,ok",
    [
        ({"gstin": "27AAPFU0939F1ZV", "state": "27"}, True),
        ({"gstin": "27AAPFU0939F1ZW"}, False),
        ({"gstin": "27AAPFU0939F1ZV", "state": "19"}, False),
        ({"state": "99"}, False),
    ],
)
def test_customer_billing_validation(db, body, ok):
    res = client.put("/api/me/billing", json={"name": "Riya", **body}, headers=USER)
    assert (res.status_code == 200) is ok, res.text


def test_admin_billing_settings_need_sac_with_gstin(db):
    base = {"legal_name": "X", "address": "Y", "gstin": "19AAGCB7383J1Z5", "invoice_prefix": "AIO"}
    assert client.put("/api/admin/settings/billing", json=base, headers=ADMIN).status_code == 422
    res = client.put("/api/admin/settings/billing", json={**base, "sac": "998314"}, headers=ADMIN)
    assert res.status_code == 200 and res.json()["settings"]["state"] == "19"


# ── Students ────────────────────────────────────────────────────────
def test_academic_domains():
    allowed = [".ac.in", ".edu", "christuniversity.in"]
    assert students.domain_allowed("iitb.ac.in", allowed)
    assert students.domain_allowed("cse.iitb.ac.in", allowed)
    assert students.domain_allowed("stanford.edu", allowed)
    assert students.domain_allowed("christuniversity.in", allowed)
    assert not students.domain_allowed("gmail.com", allowed)
    assert not students.domain_allowed("ac.in", allowed)  # the bare ending isn't a school
    assert not students.domain_allowed("fakechristuniversity.in", allowed)


@pytest.fixture
def mailer(monkeypatch):
    sent = {}

    async def send(to, code, minutes):
        sent["to"], sent["code"] = to, code
        return True

    async def mx(domain):
        return domain != "nomail.ac.in"

    monkeypatch.setattr(email, "can_send", lambda: True)
    monkeypatch.setattr(email, "send_student_code", send)
    monkeypatch.setattr(students, "has_mail_server", mx)
    return sent


def test_student_verification_flow(db, mailer):
    import asyncio

    assert client.post("/api/me/student/start", json={"email": "a@x.ac.in"}, headers=USER).status_code == 400  # off
    asyncio.run(configure("students", enabled=True))
    for bad, why in (("me@gmail.com", "school or university"), ("me@nomail.ac.in", "can't receive mail")):
        res = client.post("/api/me/student/start", json={"email": bad}, headers=USER)
        assert res.status_code == 400 and why in res.json()["detail"]
    res = client.post("/api/me/student/start", json={"email": "Riya@IITB.ac.in"}, headers=USER)
    assert res.status_code == 200 and mailer["to"] == "riya@iitb.ac.in"
    assert mailer["code"] not in jsonlib.dumps(db.tables["student_verifications"])  # stored hashed only
    wrong = client.post("/api/me/student/confirm", json={"code": "000000" if mailer["code"] != "000000" else "111111"}, headers=USER)
    assert wrong.status_code == 400 and "tries left" in wrong.json()["detail"]
    ok = client.post("/api/me/student/confirm", json={"code": mailer["code"]}, headers=USER)
    assert ok.status_code == 200 and ok.json()["verified"] is True
    assert profile(db, "u-1")["student_email"] == "riya@iitb.ac.in"


def test_student_email_links_one_account(db, mailer):
    import asyncio

    asyncio.run(configure("students", enabled=True))
    profile(db, "u-ref")["student_email"] = "riya@iitb.ac.in"
    res = client.post("/api/me/student/start", json={"email": "riya@iitb.ac.in"}, headers=USER)
    assert res.status_code == 409


def test_students_only_coupon(db, monkeypatch):
    async def free(_uid):
        return "free"

    monkeypatch.setattr(supa, "get_plan", free)
    db.tables["coupons"] = [{
        "id": "c-stu", "code": "STUDENT30", "description": "", "discount_type": "percent", "discount_value": 30,
        "max_discount": None, "plans": ["pro"], "starts_at": None, "expires_at": None, "max_redemptions": None,
        "max_per_user": None, "first_purchase_only": False, "allowed_emails": [], "auto_apply": True,
        "active": True, "students_only": True,
    }]
    assert client.post("/api/payments/quote", json={"plan": "pro"}, headers=USER).json()["coupon"] is None
    p = profile(db, "u-1")
    p["student_email"], p["student_until"] = "riya@iitb.ac.in", iso(days=200)
    q = client.post("/api/payments/quote", json={"plan": "pro"}, headers=USER).json()
    assert q["coupon"]["code"] == "STUDENT30" and q["amount"] == 6900


# ── Free student plan ───────────────────────────────────────────────
def verify_student(mailer, address="riya@iitb.ac.in"):
    assert client.post("/api/me/student/start", json={"email": address}, headers=USER).status_code == 200
    res = client.post("/api/me/student/confirm", json={"code": mailer["code"]}, headers=USER)
    assert res.status_code == 200, res.text
    return res.json()


def ts(v):
    return datetime.fromisoformat(v.replace("Z", "+00:00"))


def near(a, b, seconds=120):
    return abs((ts(a) if isinstance(a, str) else a) - (ts(b) if isinstance(b, str) else b)).total_seconds() < seconds


def test_verified_student_gets_free_pro_until_verification_ends(db, mailer):
    import asyncio

    asyncio.run(configure("students", enabled=True))
    st = verify_student(mailer)
    p = profile(db, "u-1")
    assert st["free_plan"] == "pro" and st["free_plan_name"] == "Pro"
    assert p["plan"] == "pro" and near(p["pro_until"], p["student_until"])
    assert near(p["student_until"], NOW + timedelta(days=360))
    sub = next(s for s in db.tables["subscriptions"] if s["user_id"] == "u-1")
    assert sub["plan"] == "pro" and sub["status"] == "active"


def test_no_free_plan_when_switched_off(db, mailer):
    import asyncio

    asyncio.run(configure("students", enabled=True, free_plan=""))
    st = verify_student(mailer)
    assert st["verified"] and st["free_plan"] is None and profile(db, "u-1")["plan"] == "free"


def test_reverifying_early_only_adds_the_new_time(db, mailer):
    import asyncio

    asyncio.run(configure("students", enabled=True))
    p = profile(db, "u-1")
    p.update(plan="pro", pro_until=iso(days=10), student_email="riya@iitb.ac.in", student_until=iso(days=10))
    verify_student(mailer)
    assert near(p["pro_until"], NOW + timedelta(days=360)) and near(p["pro_until"], p["student_until"])


def test_paid_days_are_kept_and_revoking_takes_back_only_student_days(db, mailer):
    import asyncio

    asyncio.run(configure("students", enabled=True))
    p = profile(db, "u-1")
    p.update(plan="pro", pro_until=iso(days=20))  # already paid for 20 days
    verify_student(mailer)
    assert near(p["pro_until"], NOW + timedelta(days=380))
    asyncio.run(students.admin_revoke("u-1"))
    assert p["student_email"] is None and p["plan"] == "pro" and near(p["pro_until"], NOW + timedelta(days=20))


def test_revoking_a_free_student_ends_pro(db, mailer):
    import asyncio

    asyncio.run(configure("students", enabled=True))
    verify_student(mailer)
    asyncio.run(students.admin_revoke("u-1"))
    p = profile(db, "u-1")
    assert p["plan"] == "free" and p["pro_until"] is None and p["student_until"] is None


@pytest.mark.asyncio
async def test_other_paid_plan_is_kept_then_falls_back_to_student_plan(db, mailer):
    await configure("students", enabled=True)
    p = profile(db, "u-1")
    p.update(plan="business", pro_until=iso(days=5), student_email="riya@iitb.ac.in", student_until=iso(days=300))
    await students._grant("u-1", "pro", None, ts(p["student_until"]))
    assert p["plan"] == "business" and near(p["pro_until"], NOW + timedelta(days=5))  # Business untouched
    p["pro_until"] = iso(minutes=-1)  # Business lapsed
    assert await students.plan_floor("u-1") == ("pro", ts(p["student_until"]).isoformat())
    assert p["plan"] == "pro" and near(p["pro_until"], p["student_until"])


@pytest.mark.asyncio
async def test_no_fallback_once_verification_expired(db):
    await configure("students", enabled=True)
    profile(db, "u-1").update(plan="pro", pro_until=iso(minutes=-1), student_until=iso(minutes=-1))
    assert await students.plan_floor("u-1") is None


def test_admin_student_plan_setting(db):
    base = {"enabled": True, "domains": [".ac.in"], "valid_months": 12}
    assert client.put("/api/admin/settings/students", json={**base, "free_plan": "gold"}, headers=ADMIN).status_code == 422
    assert client.put("/api/admin/settings/students", json={**base, "free_plan": "free"}, headers=ADMIN).status_code == 422
    assert client.put("/api/admin/settings/students", json={**base, "free_plan": ""}, headers=ADMIN).json()["settings"]["free_plan"] == ""
    res = client.get("/api/admin/students", headers=ADMIN).json()
    assert {"key": "pro", "name": "Pro"} in res["plans"] and all(p["key"] != "free" for p in res["plans"])


@pytest.mark.asyncio
async def test_student_plan_reminder_asks_to_verify_again(db, monkeypatch):
    from app.core import reminders

    p = profile(db, "u-1")
    p.update(plan="pro", pro_until=iso(days=2), student_until=iso(days=2))
    sent = []

    async def expiring(_days):
        return [{"id": "u-1", "email": p["email"], "plan": "pro", "pro_until": p["pro_until"]},
                {"id": "u-ref", "email": "ref@example.com", "plan": "pro", "pro_until": iso(days=2)}]

    async def reverify(to, *a):
        sent.append(("reverify", to))
        return True

    async def renew(to, *a):
        sent.append(("renew", to))
        return True

    async def marked(_uid):
        return None

    monkeypatch.setattr(email, "can_send", lambda: True)
    monkeypatch.setattr(supa, "expiring_profiles", expiring)
    monkeypatch.setattr(supa, "mark_reminded", marked)
    monkeypatch.setattr(email, "send_student_reverify", reverify)
    monkeypatch.setattr(email, "send_expiry_reminder", renew)
    assert await reminders.process_expiry_reminders() == 2
    assert sent == [("reverify", "someone@example.com"), ("renew", "ref@example.com")]


# ── Referrals ───────────────────────────────────────────────────────
@pytest.fixture
def no_mail(monkeypatch):
    async def ok(*a, **k):
        return True

    monkeypatch.setattr(email, "send_referral_reward", ok)


def test_referral_signup_rewards_both(db, no_mail):
    import asyncio

    asyncio.run(configure("referrals", enabled=True, friend_days=7, referrer_days=10, reward_plan="pro"))
    assert client.get("/api/referrals/info", params={"code": "friend22"}).json()["valid"] is True
    res = client.post("/api/me/referral/claim", json={"code": "friend22"}, headers=USER)
    assert res.status_code == 200, res.text
    me, ref = profile(db, "u-1"), profile(db, "u-ref")
    assert me["plan"] == "pro" and ref["plan"] == "pro"
    assert db.tables["referrals"][0]["status"] == "rewarded" and db.tables["referrals"][0]["referrer_days"] == 10
    assert client.post("/api/me/referral/claim", json={"code": "friend22"}, headers=USER).status_code == 409


def test_referral_guards(db, no_mail):
    import asyncio

    asyncio.run(configure("referrals", enabled=True))
    assert client.post("/api/me/referral/claim", json={"code": "NOPE1234"}, headers=USER).status_code == 404
    profile(db, "u-1")["referral_code"] = "MINE1234"
    assert client.post("/api/me/referral/claim", json={"code": "MINE1234"}, headers=USER).status_code == 400
    profile(db, "u-1")["created_at"] = iso(days=-30)  # not a new account
    res = client.post("/api/me/referral/claim", json={"code": "FRIEND22"}, headers=USER)
    assert res.status_code == 400 and "new accounts" in res.json()["detail"]


@pytest.mark.asyncio
async def test_referral_purchase_trigger_and_cap(db, no_mail):
    await configure("referrals", enabled=True, trigger="purchase", monthly_cap=1, referrer_days=5)
    await plans.load()
    db.tables["referrals"] = [
        {"id": "r-old", "referrer_id": "u-ref", "referred_id": "u-x", "status": "rewarded",
         "rewarded_at": iso(days=-2), "referrer_days": 5},
    ]
    user = {"id": "u-1", "email": "someone@example.com", "email_confirmed_at": "2026-01-01T00:00:00Z"}
    out = await referrals.claim(user, "FRIEND22")
    assert out["status"] == "pending" and profile(db, "u-1")["plan"] == "free"
    await referrals.on_first_purchase("u-1")
    ref = next(r for r in db.tables["referrals"] if r["referred_id"] == "u-1")
    assert ref["status"] == "rewarded" and ref["referrer_days"] == 0 and "monthly limit" in ref["reason"]


@pytest.mark.asyncio
async def test_reward_extends_an_active_paid_plan(db):
    await plans.load()
    p = profile(db, "u-1")
    p["plan"], p["pro_until"] = "business", iso(days=3)
    await referrals.grant_days("u-1", 7, "pro")
    assert p["plan"] == "business"  # never downgraded
    assert datetime.fromisoformat(p["pro_until"]) > NOW + timedelta(days=9)


# ── Share links ─────────────────────────────────────────────────────
@pytest.fixture
def shared_file(db, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "storage_dir", str(tmp_path))
    (tmp_path / "job123abc").mkdir()
    (tmp_path / "job123abc" / "report.pdf").write_bytes(b"%PDF-1.4 hello")
    db.tables["files"] = [{"id": "f-1", "user_id": "u-1", "filename": "report.pdf", "size": 14,
                           "storage_path": "https://api/api/files/download/job123abc/report.pdf", "expires_at": SOON}]
    return db


def test_share_link_lifecycle(shared_file):
    db = shared_file
    created = client.post("/api/shares", json={"download_url": "/api/files/download/job123abc/report.pdf",
                                               "hours": 72, "password": "s3cret", "max_downloads": 1}, headers=USER)
    assert created.status_code == 201, created.text
    link = created.json()
    assert link["expires_at"] == SOON  # capped at the file's own deletion time
    assert db.tables["share_links"][0]["password_hash"].startswith("scrypt$")
    token = link["token"]
    info = client.get(f"/api/shares/public/{token}").json()
    assert info == {"filename": "report.pdf", "size": 14, "expires_at": SOON, "has_password": True, "state": "active"}
    assert client.post(f"/api/shares/public/{token}/unlock", json={"password": "nope"}).status_code == 403
    url = client.post(f"/api/shares/public/{token}/unlock", json={"password": "s3cret"}).json()["url"]
    dl = client.get(url)
    assert dl.status_code == 200 and dl.content == b"%PDF-1.4 hello"
    # one download allowed
    assert client.post(f"/api/shares/public/{token}/unlock", json={"password": "s3cret"}).status_code == 410
    assert client.get(url.replace("&t=", "&t=0")).status_code in (403, 410)


def test_cannot_share_someone_elses_file(shared_file):
    shared_file.tables["files"][0]["user_id"] = "u-ref"
    res = client.post("/api/shares", json={"download_url": "/api/files/download/job123abc/report.pdf"}, headers=USER)
    assert res.status_code == 404


def test_expired_ticket_is_refused(shared_file):
    token = client.post("/api/shares", json={"download_url": "/api/files/download/job123abc/report.pdf"},
                        headers=USER).json()["token"]
    old = int(time.time()) - 10
    t = shares._ticket(token, old)
    assert client.get(f"/api/shares/public/{token}/file?e={old}&t={t}").status_code == 403


# ── URL import ──────────────────────────────────────────────────────
@pytest.mark.parametrize("url", ["http://127.0.0.1/a.pdf", "http://10.0.0.5/a.pdf", "http://169.254.169.254/latest",
                                 "file:///etc/passwd", "ftp://example.com/a"])
@pytest.mark.asyncio
async def test_import_blocks_private_addresses(url):
    with pytest.raises(url_import.ImportError_):
        await url_import.fetch(url, 1024)


# ── Feedback ────────────────────────────────────────────────────────
def test_feedback_and_admin_summary(db):
    for rating, reason in ((1, ""), (-1, "wrong_output"), (-1, "too_slow")):
        assert client.post("/api/feedback", json={"tool": "compress-pdf", "rating": rating, "reason": reason}).status_code == 201
    client.post("/api/feedback", json={"tool": "merge-pdf", "rating": 1}, headers=USER)
    assert client.post("/api/feedback", json={"tool": "merge-pdf", "rating": 5}).status_code == 422
    s = client.get("/api/admin/feedback", headers=ADMIN).json()
    worst = s["tools"][0]
    assert worst["tool"] == "compress-pdf" and worst["down"] == 2 and round(worst["satisfaction"], 2) == 0.33
    assert db.tables["tool_feedback"][-1]["user_id"] == "u-1"


# ── Auto-renew subscriptions ────────────────────────────────────────
def test_billing_periods():
    assert payments.billing_period(30) == ("monthly", 1)
    assert payments.billing_period(365) == ("yearly", 1)
    assert payments.billing_period(90) == ("monthly", 3)
    assert payments.billing_period(14) == ("weekly", 2)
    assert payments.billing_period(3) is None


@pytest.fixture
def rzp(db, monkeypatch):
    monkeypatch.setattr(settings, "razorpay_key_id", "rzp_test_x")
    monkeypatch.setattr(settings, "razorpay_key_secret", "secret")
    monkeypatch.setattr(settings, "razorpay_webhook_secret", "whsec")
    monkeypatch.setattr(settings, "razorpay_subscriptions", True)
    calls: list[tuple] = []
    subs: dict[str, dict] = {}

    async def fake(method, path, **kw):
        calls.append((method, path, kw.get("json")))
        if path == "/plans":
            return {"id": f"plan_{len(calls)}"}
        if path == "/subscriptions":
            sid = f"sub_{len(subs) + 1}"
            subs[sid] = {"id": sid, "notes": kw["json"]["notes"], "status": "created"}
            return subs[sid]
        if path.startswith("/subscriptions/") and path.endswith("/cancel"):
            return {"status": "cancelled"}
        if path.startswith("/subscriptions/"):
            return subs[path.split("/")[2]]
        if path.startswith("/payments/"):
            return {"id": path.split("/")[2], "status": "captured", "amount": 9900, "currency": "INR",
                    "created_at": int(time.time())}
        raise AssertionError(path)

    async def free(_uid):
        return "free"

    async def record(p):
        return p["payment_id"] not in {x["id"] for x in db.tables["payments"]} and not db.tables["payments"].append(
            {"id": p["payment_id"], "user_id": p["user_id"], "amount": p["amount"]})

    async def grant(user_id, plan, **kw):
        return "2027-01-08T00:00:00+00:00"

    monkeypatch.setattr(payments, "_rzp", fake)
    monkeypatch.setattr(supa, "get_plan", free)
    monkeypatch.setattr(supa, "record_payment", record)
    monkeypatch.setattr(payments, "_grant_plan", grant)

    async def until(_uid):
        return "2027-01-08T00:00:00+00:00"

    monkeypatch.setattr(supa, "get_pro_until", until)
    return calls


def sign(payment_id, sub_id):
    return hmac.new(b"secret", f"{payment_id}|{sub_id}".encode(), hashlib.sha256).hexdigest()


def test_auto_renew_flow(rzp, db):
    sub = client.post("/api/payments/subscribe", json={"plan": "pro"}, headers=USER)
    assert sub.status_code == 200, sub.text
    sid = sub.json()["subscription_id"]
    assert [c[1] for c in rzp] == ["/plans", "/subscriptions"]
    bad = client.post("/api/payments/subscribe/verify",
                      json={"razorpay_payment_id": "pay_1", "razorpay_subscription_id": sid, "razorpay_signature": "x"},
                      headers=USER)
    assert bad.status_code == 400
    ok = client.post("/api/payments/subscribe/verify",
                     json={"razorpay_payment_id": "pay_1", "razorpay_subscription_id": sid,
                           "razorpay_signature": sign("pay_1", sid)}, headers=USER)
    assert ok.status_code == 200 and ok.json()["auto_renew"] is True
    row = db.tables["subscriptions"][0]
    assert row["auto_renew"] is True and row["razorpay_subscription_id"] == sid
    # A second subscription attempt reuses nothing new until auto-renew is off.
    assert client.post("/api/payments/subscribe", json={"plan": "pro"}, headers=USER).status_code == 409

    # Renewal arrives by webhook.
    event = {"event": "subscription.charged", "payload": {
        "subscription": {"entity": {"id": sid, "notes": {"user_id": "u-1", "plan": "pro"}}},
        "payment": {"entity": {"id": "pay_2"}}}}
    raw = jsonlib.dumps(event).encode()
    sig = hmac.new(b"whsec", raw, hashlib.sha256).hexdigest()
    assert client.post("/api/payments/webhook", content=raw, headers={"x-razorpay-signature": sig}).status_code == 200
    assert {p["id"] for p in db.tables["payments"]} == {"pay_1", "pay_2"}

    # Turning auto-renew off keeps the plan until the period ends.
    res = client.post("/api/payments/subscription/cancel", headers=USER)
    assert res.status_code == 200 and res.json()["auto_renew"] is False
    assert rzp[-1][1].endswith("/cancel") and rzp[-1][2] == {"cancel_at_cycle_end": 1}
    assert db.tables["subscriptions"][0]["auto_renew"] is False


def test_razorpay_plan_is_created_once(rzp, db):
    client.post("/api/payments/subscribe", json={"plan": "pro"}, headers=USER)
    db.tables["subscriptions"] = []
    client.post("/api/payments/subscribe", json={"plan": "pro"}, headers=USER)
    assert [c[1] for c in rzp].count("/plans") == 1


def test_auto_renew_off_by_default(db):
    assert client.post("/api/payments/subscribe", json={"plan": "pro"}, headers=USER).status_code == 503


# ── 'File ready' emails ─────────────────────────────────────────────
@pytest.mark.asyncio
async def test_job_ready_email_respects_preference(db, monkeypatch):
    sent = []

    async def send(to, tool, filename, kept):
        sent.append((to, tool, filename, kept))
        return True

    monkeypatch.setattr(email, "can_send", lambda: True)
    monkeypatch.setattr(email, "send_job_ready", send)
    assert await notify.job_ready("u-1", "video/convert", "clip.mp4", 1440) is True
    assert sent == [("someone@example.com", "Video Convert", "clip.mp4", "1 day")]
    profile(db, "u-1")["notify_email"] = False
    assert await notify.job_ready("u-1", "video/convert", "clip.mp4", 60) is False
