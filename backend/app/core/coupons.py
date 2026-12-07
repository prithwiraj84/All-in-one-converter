"""Discount coupons — created in the Admin Panel, applied at checkout.

A coupon is checked and priced on the server when the Razorpay order is
created; the discounted amount and the coupon are stored on the order, so the
browser can never change the price. A redemption is recorded once the payment
is captured (or straight away for a 100 %-off coupon, which needs no payment).

Rules an admin can set per coupon: percent or fixed amount, a cap on percent
discounts, which plans it covers, start / end dates, total and per-person use
limits, first-purchase-only, an allow-list of emails, auto-apply (no code
needed) and active / paused.
"""
from __future__ import annotations

import logging
import re
from datetime import datetime, timezone

from app.config import settings
from app.core import admin_store as store, plans as catalog, students
from app.core.errors import AdminStoreError, ProcessingError

logger = logging.getLogger("aio.coupons")

CODE_RE = re.compile(r"^[A-Z0-9][A-Z0-9_-]{2,31}$")
MIN_CHARGE = 100  # Razorpay's minimum order: ₹1 (in paise)
_FIELDS = (
    "id,code,description,discount_type,discount_value,max_discount,plans,starts_at,expires_at,"
    "max_redemptions,max_per_user,first_purchase_only,allowed_emails,auto_apply,active,students_only,"
    "created_at,updated_at"
)


class CouponError(ProcessingError):
    """The coupon can't be used for this purchase; the message is shown to the buyer."""

    def __init__(self, message: str):
        super().__init__(message, code="coupon_invalid", http_status=400)


def normalize_code(code: str | None) -> str:
    return re.sub(r"\s+", "", code or "").upper()


def _ts(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


# ── Pure rules (no I/O) ─────────────────────────────────────────────
def discount_for(coupon: dict, amount: int) -> int:
    """Discount in paise for a plan priced `amount`. Rounded to whole rupees so
    receipts never show fractions, and never more than the price."""
    if coupon["discount_type"] == "percent":
        off = amount * int(coupon["discount_value"]) / 100
        if coupon.get("max_discount"):
            off = min(off, int(coupon["max_discount"]))
    else:
        off = int(coupon["discount_value"])
    off = int(round(off / 100.0)) * 100
    return max(0, min(off, amount))


def final_amount(amount: int, discount: int) -> int:
    """What the buyer pays: free, or at least Razorpay's ₹1 minimum."""
    left = amount - discount
    if left <= 0:
        return 0
    return max(left, MIN_CHARGE)


def status_of(coupon: dict, used_total: int, now: datetime | None = None) -> str:
    """active · paused · scheduled · expired · used_up (shown in the admin list)."""
    now = now or datetime.now(timezone.utc)
    if not coupon.get("active"):
        return "paused"
    starts, expires = _ts(coupon.get("starts_at")), _ts(coupon.get("expires_at"))
    if expires and now >= expires:
        return "expired"
    if coupon.get("max_redemptions") and used_total >= int(coupon["max_redemptions"]):
        return "used_up"
    if starts and now < starts:
        return "scheduled"
    return "active"


def check(
    coupon: dict,
    *,
    plan: str,
    user_email: str | None,
    used_total: int,
    used_by_user: int,
    has_paid_before: bool,
    now: datetime | None = None,
    is_student: bool = False,
) -> None:
    """Raise CouponError (with a buyer-friendly message) if it can't be used."""
    state = status_of(coupon, used_total, now)
    if state == "paused":
        raise CouponError("This coupon isn't active right now.")
    if state == "expired":
        raise CouponError("This coupon has expired.")
    if state == "used_up":
        raise CouponError("This coupon has reached its usage limit.")
    if state == "scheduled":
        raise CouponError("This coupon isn't valid yet.")
    plans = coupon.get("plans") or catalog.paid_keys()
    if plan not in plans:
        names = " or ".join(catalog.name(p) for p in plans)
        raise CouponError(f"This coupon only works for the {names} plan.")
    allowed = [e.lower() for e in coupon.get("allowed_emails") or []]
    if allowed and (user_email or "").lower() not in allowed:
        raise CouponError("This coupon isn't available for your account.")
    if coupon.get("first_purchase_only") and has_paid_before:
        raise CouponError("This coupon is for first-time purchases only.")
    if coupon.get("max_per_user") and used_by_user >= int(coupon["max_per_user"]):
        raise CouponError("You've already used this coupon.")
    if coupon.get("students_only") and not is_student:
        raise CouponError("This discount is for verified students. Verify your student email in Settings first.")


def label(coupon: dict) -> str:
    if coupon["discount_type"] == "percent":
        return f"{coupon['discount_value']}% off"
    return f"₹{int(coupon['discount_value']) // 100:,} off"


# ── Data access ─────────────────────────────────────────────────────
async def get_by_code(code: str) -> dict | None:
    rows = await store._select("coupons", {"code": f"eq.{code}", "select": _FIELDS, "limit": "1"})
    return rows[0] if rows else None


async def get(coupon_id: str) -> dict | None:
    rows = await store._select("coupons", {"id": f"eq.{coupon_id}", "select": _FIELDS, "limit": "1"})
    return rows[0] if rows else None


async def _usage(coupon_id: str, user_id: str) -> tuple[int, int]:
    rows = await store._select(
        "coupon_redemptions", {"coupon_id": f"eq.{coupon_id}", "select": "user_id", "limit": "100000"}
    )
    return len(rows), sum(1 for r in rows if r.get("user_id") == user_id)


async def _has_paid_before(user_id: str) -> bool:
    rows = await store._select(
        "payments", {"user_id": f"eq.{user_id}", "amount": "gt.0", "select": "id", "limit": "1"}
    )
    return bool(rows)


async def _evaluate(coupon: dict, user: dict, plan: str) -> tuple[dict, int]:
    used_total, used_by_user = await _usage(coupon["id"], user["id"])
    check(
        coupon,
        plan=plan,
        user_email=user.get("email"),
        used_total=used_total,
        used_by_user=used_by_user,
        has_paid_before=await _has_paid_before(user["id"]) if coupon.get("first_purchase_only") else False,
        is_student=await students.is_verified(user["id"]) if coupon.get("students_only") else False,
    )
    return coupon, used_by_user


async def quote(user: dict, plan: str, code: str | None) -> dict:
    """Price `plan` for this buyer. With a code, that coupon must be valid
    (CouponError otherwise). Without one, the best auto-apply coupon is used."""
    await catalog.load()
    amount = catalog.price(plan)
    if amount is None:
        raise CouponError("This plan isn't available to buy right now.")
    out = {
        "plan": plan,
        "currency": settings.razorpay_currency,
        "original_amount": amount,
        "discount": 0,
        "amount": amount,
        "coupon": None,
        "free": False,
    }
    code = normalize_code(code)
    best: tuple[dict, int, int] | None = None  # (coupon, discount, used_by_user)
    try:
        if code:
            coupon = await get_by_code(code)
            if not coupon:
                raise CouponError("That coupon code isn't valid. Check the spelling and try again.")
            _, used = await _evaluate(coupon, user, plan)
            best = (coupon, discount_for(coupon, amount), used)
        else:
            autos = await store._select(
                "coupons",
                {"active": "eq.true", "auto_apply": "eq.true", "plans": f"cs.{{{plan}}}", "select": _FIELDS},
            )
            for coupon in autos:
                try:
                    _, used = await _evaluate(coupon, user, plan)
                except CouponError:
                    continue
                off = discount_for(coupon, amount)
                if not best or off > best[1]:
                    best = (coupon, off, used)
    except AdminStoreError:
        if code:
            raise CouponError("Coupons can't be checked right now. Please try again in a minute.")
        logger.warning("auto-apply coupon lookup failed", exc_info=True)  # pay full price
        return out

    if best:
        coupon, off, used = best
        pay = final_amount(amount, off)
        out.update(
            discount=amount - pay,
            amount=pay,
            free=pay == 0,
            coupon={
                "id": coupon["id"],
                "code": coupon["code"],
                "label": label(coupon),
                "auto_applied": not code,
                "uses_by_user": used,
            },
        )
    return out


async def record_redemption(paid: dict) -> None:
    """Log a used coupon for a fulfilled payment. Best-effort: never blocks the
    plan grant (the payment's order notes keep the coupon on record anyway)."""
    try:
        await store._request(
            "POST", "/rest/v1/coupon_redemptions",
            json={
                "coupon_id": paid.get("coupon_id") or None,
                "code": paid["coupon_code"],
                "user_id": paid["user_id"],
                "payment_id": paid["payment_id"],
                "plan": paid["plan"],
                "original_amount": int(paid.get("original_amount") or paid["amount"]),
                "discount_amount": int(paid.get("discount") or 0),
                "final_amount": int(paid["amount"]),
                "currency": paid["currency"],
            },
            prefer="return=minimal",
        )
    except AdminStoreError as exc:
        if exc.http_status != 409:  # 409 = already recorded
            logger.error("coupon redemption not recorded for %s", paid.get("payment_id"), exc_info=True)


# ── Admin CRUD ──────────────────────────────────────────────────────
async def admin_list() -> list[dict]:
    coupons = await store._select("coupons", {"select": _FIELDS, "order": "created_at.desc", "limit": "1000"})
    stats: dict[str, dict] = {}
    if coupons:
        rows = await store._select(
            "coupon_redemptions",
            {"select": "coupon_id,discount_amount,final_amount", "coupon_id": "not.is.null", "limit": "100000"},
        )
        for r in rows:
            s = stats.setdefault(r["coupon_id"], {"uses": 0, "discount_total": 0, "revenue": 0})
            s["uses"] += 1
            s["discount_total"] += int(r.get("discount_amount") or 0)
            s["revenue"] += int(r.get("final_amount") or 0)
    now = datetime.now(timezone.utc)
    for c in coupons:
        s = stats.get(c["id"], {"uses": 0, "discount_total": 0, "revenue": 0})
        c.update(s, status=status_of(c, s["uses"], now))
    return coupons


async def admin_create(data: dict) -> dict:
    try:
        resp = await store._request("POST", "/rest/v1/coupons", json=data, prefer="return=representation")
    except AdminStoreError as exc:
        if exc.http_status == 409:
            raise AdminStoreError(f"A coupon with the code {data['code']} already exists.", 409) from exc
        raise
    return resp.json()[0]


async def admin_update(coupon_id: str, data: dict) -> dict:
    data = {**data, "updated_at": datetime.now(timezone.utc).isoformat()}
    try:
        rows = await store._update("coupons", {"id": f"eq.{coupon_id}"}, data)
    except AdminStoreError as exc:
        if exc.http_status == 409:
            raise AdminStoreError(f"A coupon with the code {data.get('code')} already exists.", 409) from exc
        raise
    if not rows:
        raise AdminStoreError("Coupon not found.", 404)
    return rows[0]


async def admin_delete(coupon_id: str) -> int:
    # Past redemptions keep their code (coupon_id becomes null), so reports stay intact.
    return await store._delete("coupons", {"id": f"eq.{coupon_id}"})


async def admin_redemptions(coupon_id: str) -> list[dict]:
    rows = await store._select(
        "coupon_redemptions",
        {"coupon_id": f"eq.{coupon_id}", "select": "*", "order": "created_at.desc", "limit": "500"},
    )
    return await store._with_emails(rows)
