"""Razorpay payments — buy or renew a paid plan.

Flow: create-order → Razorpay Checkout (frontend) → verify → grant the plan. The
webhook is a server-side backstop for when the browser callback is lost. Every
grant is confirmed against Razorpay's API — the order's notes (set by us at
create-order) decide the user + plan, the payment must cover the full order, and
authorized-only payments are captured — then recorded in the `payments` ledger so
the callback and the webhook never grant the same payment twice.

Coupons (Admin Panel -> Coupons) are priced here on the server: `quote` shows the
buyer the price, `create-order` charges the discounted amount and stores the
coupon in the order's notes, and fulfilment records the redemption. A coupon
that makes the plan free is activated through `redeem` without Razorpay.

Razorpay is called over its REST API with httpx; signatures are verified locally
with HMAC-SHA256 (no SDK dependency).
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from pydantic import BaseModel

from app.config import settings
from app.core import coupons, email as email_mod, plans, supa
from app.core.quota import require_user

logger = logging.getLogger("aio.payments")
router = APIRouter(prefix="/api/payments", tags=["payments"])

_RZP_API = "https://api.razorpay.com/v1"
# Subscribe the Razorpay webhook to these; duplicates are deduped by the ledger.
_WEBHOOK_EVENTS = ("payment.authorized", "payment.captured", "order.paid")


class CreateOrderIn(BaseModel):
    plan: str  # "pro" | "business"
    coupon: str | None = None  # optional coupon code


class VerifyIn(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str
    plan: str | None = None  # informational only — the order's notes decide the plan


def _auth_header() -> str:
    raw = f"{settings.razorpay_key_id}:{settings.razorpay_key_secret}".encode()
    return "Basic " + base64.b64encode(raw).decode()


def _dev_mode() -> bool:
    """Free self-upgrades for local testing: explicit opt-in, and only without keys."""
    return settings.payments_dev_mode and not settings.razorpay_enabled


def _verify_payment_signature(order_id: str, payment_id: str, signature: str) -> bool:
    secret = (settings.razorpay_key_secret or "").encode()
    expected = hmac.new(secret, f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature or "")


def _verify_webhook_signature(raw_body: bytes, signature: str) -> bool:
    secret = (settings.razorpay_webhook_secret or "").encode()
    if not secret:
        return False
    expected = hmac.new(secret, raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature or "")


async def _rzp(method: str, path: str, **kwargs) -> dict:
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.request(
            method, f"{_RZP_API}{path}", headers={"Authorization": _auth_header()}, **kwargs
        )
    resp.raise_for_status()
    return resp.json()


async def _settle(payment_id: str, order_id: str | None = None) -> dict | None:
    """Confirm a payment with Razorpay, capturing it if it's only authorized.
    Returns the fulfilment details, or None if it isn't a fully paid plan order
    of ours. Raises httpx errors when Razorpay can't be reached."""
    await plans.load()
    payment = await _rzp("GET", f"/payments/{payment_id}")
    if not payment.get("order_id") or (order_id and payment["order_id"] != order_id):
        return None
    order = await _rzp("GET", f"/orders/{payment['order_id']}")
    notes = order.get("notes") if isinstance(order.get("notes"), dict) else {}
    user_id, plan = notes.get("user_id"), notes.get("plan")
    if not user_id or not plans.exists(plan) or payment.get("amount") != order.get("amount"):
        logger.warning("payment %s does not match a plan order", payment_id)
        return None

    if payment.get("status") == "authorized":
        try:
            payment = await _rzp(
                "POST", f"/payments/{payment_id}/capture",
                json={"amount": payment["amount"], "currency": payment["currency"]},
            )
        except httpx.HTTPStatusError:
            # Most likely captured concurrently (callback + webhook) — re-check.
            payment = await _rzp("GET", f"/payments/{payment_id}")
    if payment.get("status") != "captured":
        return None

    ts = payment.get("created_at")
    return {
        "payment_id": payment_id,
        "order_id": order["id"],
        "user_id": user_id,
        "plan": plan,
        "amount": payment["amount"],
        "currency": payment["currency"],
        "paid_at": datetime.fromtimestamp(ts, timezone.utc) if ts else datetime.now(timezone.utc),
        # Set by create-order when a coupon was applied (notes are ours, not the browser's).
        "coupon_id": notes.get("coupon_id"),
        "coupon_code": notes.get("coupon_code"),
        "original_amount": _int(notes.get("original_amount")),
        "discount": _int(notes.get("discount")),
    }


def _int(value) -> int | None:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


async def _current_until(user_id: str, plan: str) -> datetime | None:
    """Expiry of the user's own active plan, if it's the same plan being bought."""
    if await supa.get_plan(user_id) != plan:
        return None
    raw = await supa.get_pro_until(user_id)
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00")) if raw else None
    except ValueError:
        return None


async def _grant_plan(
    user_id: str, plan: str, *, paid_at: datetime | None = None, stack: bool = False
) -> str:
    """Activate `plan` for its validity window. With `stack` (a payment the ledger
    confirmed is new), renewing the same plan early adds onto the remaining days.
    Without it the window is anchored to the payment time and never shortens an
    existing one, so re-processing the same payment can't extend access."""
    start = paid_at or datetime.now(timezone.utc)
    current = await _current_until(user_id, plan)
    if stack and current and current > start:
        start = current
    until = start + timedelta(days=plans.period_days(plan))
    if current and current > until:
        until = current
    await supa.set_plan(user_id, plan, until.isoformat())
    return until.isoformat()


async def _fulfil(paid: dict) -> tuple[str, bool]:
    """Grant the plan for a settled payment exactly once.
    Returns (valid-until ISO, whether this call granted it)."""
    fresh = await supa.record_payment(paid)
    if fresh is False:  # already fulfilled (checkout callback and webhook both arrive)
        return (await supa.get_pro_until(paid["user_id"])) or "", False
    try:
        until = await _grant_plan(paid["user_id"], paid["plan"], paid_at=paid["paid_at"], stack=bool(fresh))
    except Exception:
        if fresh:
            await supa.delete_payment(paid["payment_id"])  # let a retry fulfil it
        raise
    if paid.get("coupon_code"):
        await coupons.record_redemption(paid)
    return until, True


async def _notify_purchase(
    user_id: str, plan: str, until: str, amount: int | None = None, order_id: str | None = None
) -> None:
    """Look up the buyer's email and send the thank-you (used by the webhook)."""
    addr = await supa.user_email(user_id)
    if addr:
        await email_mod.send_purchase_thankyou(
            addr, plan, until, amount=amount, currency=settings.razorpay_currency, order_id=order_id
        )


@router.get("/config")
async def config() -> dict:
    """Public payment config for the checkout UI (key_id is publishable), with
    every plan on sale (Admin Panel → Plans)."""
    await plans.load()
    on_sale = {
        p["key"]: {"name": p["name"], "amount": p["price"], "period_days": p["period_days"]}
        for p in plans.ordered()
        if p["purchasable"] and p["price"] > 0
    }
    return {
        "enabled": settings.razorpay_enabled,
        "dev_mode": _dev_mode(),
        "key_id": settings.razorpay_key_id,
        "currency": settings.razorpay_currency,
        "period_days": next(iter(on_sale.values()), {}).get("period_days", 30),
        "plans": on_sale,
    }


async def _check_plan_choice(user: dict, plan: str) -> None:
    await plans.load()
    if plans.price(plan) is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This plan isn't available to buy right now.")
    # Don't sell a cheaper plan over an active pricier one (it would cut access).
    current = await supa.get_plan(user["id"])
    if current not in (plan, plans.FREE) and plans.exists(current) and plans.resolve(current)["price"] > plans.resolve(plan)["price"]:
        name = plans.name(current)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"You're already on {name} — renew {name} instead.")


@router.post("/quote")
async def quote(body: CreateOrderIn, user: dict = Depends(require_user)) -> dict:
    """Price shown in the checkout summary: the plan price, minus a typed coupon
    code or the best automatic coupon. Invalid codes return 400 with the reason."""
    await _check_plan_choice(user, body.plan)
    return await coupons.quote(user, body.plan, body.coupon)


@router.post("/create-order")
async def create_order(body: CreateOrderIn, user: dict = Depends(require_user)) -> dict:
    if not settings.razorpay_enabled:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Payments are not configured yet.")
    await _check_plan_choice(user, body.plan)
    priced = await coupons.quote(user, body.plan, body.coupon)
    if priced["free"]:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This coupon makes the plan free — activate it instead.")
    amount = priced["amount"]

    notes = {"user_id": user["id"], "plan": body.plan}
    if priced["coupon"]:
        notes.update(
            coupon_id=priced["coupon"]["id"],
            coupon_code=priced["coupon"]["code"],
            original_amount=str(priced["original_amount"]),
            discount=str(priced["discount"]),
        )
    payload = {
        "amount": amount,
        "currency": settings.razorpay_currency,
        "receipt": f"u{user['id'][:8]}-{body.plan}",
        "notes": notes,
    }
    try:
        order = await _rzp("POST", "/orders", json=payload)
    except Exception as exc:  # noqa: BLE001
        logger.warning("razorpay create order failed", exc_info=True)
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Could not start checkout. Please try again.") from exc

    return {
        "order_id": order["id"],
        "amount": amount,
        "currency": settings.razorpay_currency,
        "key_id": settings.razorpay_key_id,
        "plan": body.plan,
        "email": user.get("email"),
        "coupon": priced["coupon"],
        "discount": priced["discount"],
    }


@router.post("/redeem")
async def redeem(body: CreateOrderIn, background: BackgroundTasks, user: dict = Depends(require_user)) -> dict:
    """Activate a plan with a 100%-off coupon — no payment involved."""
    await _check_plan_choice(user, body.plan)
    if not coupons.normalize_code(body.coupon):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Enter a coupon code.")
    priced = await coupons.quote(user, body.plan, body.coupon)
    if not priced["free"]:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This coupon gives a discount — continue to payment.")
    c = priced["coupon"]
    paid = {
        # Deterministic per (coupon, user, use number): a double-click or a
        # parallel request hits the same ledger id, so the plan is granted once.
        "payment_id": f"coupon_{c['id'][:8]}_{user['id'][:8]}_{c['uses_by_user'] + 1}",
        "order_id": f"coupon:{c['code']}",
        "user_id": user["id"],
        "plan": body.plan,
        "amount": 0,
        "currency": priced["currency"],
        "paid_at": datetime.now(timezone.utc),
        "coupon_id": c["id"],
        "coupon_code": c["code"],
        "original_amount": priced["original_amount"],
        "discount": priced["discount"],
    }
    try:
        until, fresh = await _fulfil(paid)
    except Exception as exc:  # noqa: BLE001
        logger.error("free coupon activation failed for %s", user["id"], exc_info=True)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Couldn't activate the plan. Please try again.") from exc
    if not fresh:
        raise HTTPException(status.HTTP_409_CONFLICT, "This coupon was already applied to your account.")
    background.add_task(email_mod.send_purchase_thankyou, user.get("email"), body.plan, until, amount=0)
    logger.info("plan %s activated for %s with free coupon %s", body.plan, user["id"], c["code"])
    return {"plan": body.plan, "until": until, "coupon": c["code"]}


@router.post("/verify")
async def verify(body: VerifyIn, background: BackgroundTasks, user: dict = Depends(require_user)) -> dict:
    if not settings.razorpay_enabled:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Payments are not configured yet.")
    if not _verify_payment_signature(body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Payment verification failed.")
    try:
        paid = await _settle(body.razorpay_payment_id, body.razorpay_order_id)
    except httpx.HTTPError as exc:
        logger.warning("razorpay payment lookup failed", exc_info=True)
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "We couldn't confirm the payment with Razorpay yet. If you were charged, your plan "
            "will be activated automatically in a few minutes.",
        ) from exc
    if paid is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This payment hasn't been completed.")
    if paid["user_id"] != user["id"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This payment belongs to a different account.")
    try:
        until, fresh = await _fulfil(paid)
    except Exception as exc:  # noqa: BLE001
        logger.error("plan grant failed for payment %s", paid["payment_id"], exc_info=True)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Payment received, but activating your plan failed. It will be retried automatically.",
        ) from exc
    if fresh:
        background.add_task(
            email_mod.send_purchase_thankyou,
            user.get("email"),
            paid["plan"],
            until,
            amount=paid["amount"],
            currency=paid["currency"],
            order_id=paid["order_id"],
        )
    return {"plan": paid["plan"], "until": until}


@router.post("/dev-upgrade")
async def dev_upgrade(body: CreateOrderIn, background: BackgroundTasks, user: dict = Depends(require_user)) -> dict:
    """Local-testing shortcut: grant the plan WITHOUT payment. Only works when
    PAYMENTS_DEV_MODE=true and Razorpay keys are unset — refused everywhere else."""
    if not _dev_mode():
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Use checkout to upgrade.")
    await plans.load()
    if not plans.exists(body.plan) or body.plan == plans.FREE:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unknown plan.")
    until = await _grant_plan(user["id"], body.plan)
    background.add_task(email_mod.send_purchase_thankyou, user.get("email"), body.plan, until)
    return {"plan": body.plan, "until": until, "dev": True}


@router.post("/webhook")
async def webhook(request: Request, background: BackgroundTasks) -> dict:
    """Server-side confirmation (configure in the Razorpay dashboard)."""
    raw = await request.body()
    signature = request.headers.get("x-razorpay-signature", "")
    if not _verify_webhook_signature(raw, signature):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid signature.")

    try:
        event = json.loads(raw)
    except Exception:  # noqa: BLE001
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid payload.")

    if event.get("event") not in _WEBHOOK_EVENTS:
        return {"ok": True}
    payment_id = (((event.get("payload") or {}).get("payment") or {}).get("entity") or {}).get("id")
    if not payment_id:
        return {"ok": True}
    try:
        paid = await _settle(payment_id)
        if paid:
            until, fresh = await _fulfil(paid)
            if fresh:
                background.add_task(
                    _notify_purchase, paid["user_id"], paid["plan"], until, paid["amount"], paid["order_id"]
                )
    except Exception as exc:  # noqa: BLE001
        # A non-2xx makes Razorpay retry later (transient Razorpay/Supabase errors).
        logger.warning("webhook fulfilment failed for %s", payment_id, exc_info=True)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Fulfilment failed; retry later.") from exc
    return {"ok": True}
