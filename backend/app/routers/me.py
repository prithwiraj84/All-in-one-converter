"""Current-user info — the authoritative *effective* plan.

The frontend reads this (not `profiles.plan` directly) so that a Free user who
belongs to a Business team correctly sees Business everywhere (badge, no ads,
limits, dashboard). `owner` distinguishes a paying owner from an inherited
member so billing/owner-only UI can be hidden for members.
"""
from __future__ import annotations

import asyncio

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from fastapi.responses import Response
from pydantic import BaseModel, Field, field_validator, model_validator
from starlette.concurrency import run_in_threadpool

from app.config import settings
from app.core import admin_store as store, app_settings, email as email_mod, invoices, referrals, students, supa
from app.core.errors import AdminStoreError
from app.core.quota import is_admin, require_user

router = APIRouter(prefix="/api/me", tags=["me"])


async def _programs() -> tuple[dict, dict]:
    try:
        return await app_settings.get("referrals"), await app_settings.get("students")
    except AdminStoreError:
        return {"enabled": False}, {"enabled": False}


@router.get("/plan")
async def my_plan(user: dict = Depends(require_user)) -> dict:
    uid = user["id"]
    # Looked up together: every page with a plan badge or limit waits for this.
    plan, owner, (ref_cfg, stu_cfg) = await asyncio.gather(
        supa.effective_plan(uid, user.get("email")), supa.is_paying_owner(uid), _programs()
    )
    pro_until = await supa.get_pro_until(uid) if owner else None
    # `admin` shows the dashboard's Admin Panel link (the API itself re-checks).
    # `features` tells the dashboard which optional programs are switched on.
    return {
        "plan": plan, "owner": owner, "pro_until": pro_until, "admin": is_admin(user),
        "features": {
            "referrals": bool(ref_cfg.get("enabled")),
            "students": bool(stu_cfg.get("enabled")),
            "auto_renew": settings.razorpay_enabled and settings.razorpay_subscriptions,
        },
    }


@router.post("/welcome")
async def welcome(background: BackgroundTasks, user: dict = Depends(require_user)) -> dict:
    """Send the one-time welcome email (idempotent — safe to call on every login)."""
    uid = user["id"]
    if await supa.is_welcomed(uid):
        return {"sent": False}
    # Mark first to avoid a duplicate send if two sessions race; then email.
    await supa.mark_welcomed(uid)
    meta = user.get("user_metadata") or {}
    name = meta.get("full_name") or meta.get("name")
    background.add_task(email_mod.send_welcome, user.get("email"), name)
    return {"sent": True}


# ── Preferences ─────────────────────────────────────────────────────
class PreferencesIn(BaseModel):
    notify_email: bool


@router.get("/preferences")
async def get_preferences(user: dict = Depends(require_user)) -> dict:
    rows = await store._select("profiles", {"id": f"eq.{user['id']}", "select": "notify_email", "limit": "1"})
    return {"notify_email": bool(rows[0].get("notify_email", True)) if rows else True}


@router.patch("/preferences")
async def set_preferences(body: PreferencesIn, user: dict = Depends(require_user)) -> dict:
    await store._update("profiles", {"id": f"eq.{user['id']}"}, {"notify_email": body.notify_email})
    return {"notify_email": body.notify_email}


# ── Billing details & invoices ──────────────────────────────────────
class BillingIn(BaseModel):
    name: str = Field("", max_length=80)
    company: str = Field("", max_length=120)
    gstin: str = Field("", max_length=15)
    address: str = Field("", max_length=300)
    state: str = Field("", max_length=2)

    @field_validator("gstin")
    @classmethod
    def _gstin(cls, v: str) -> str:
        v = v.strip().upper()
        if v and not invoices.gstin_valid(v):
            raise ValueError("That GSTIN isn't valid — check the 15 characters.")
        return v

    @field_validator("state")
    @classmethod
    def _state(cls, v: str) -> str:
        if v and v not in invoices.STATES:
            raise ValueError("Choose a state from the list.")
        return v

    @model_validator(mode="after")
    def _match(self) -> "BillingIn":
        if self.gstin and self.state and self.gstin[:2] != self.state:
            raise ValueError("The GSTIN belongs to a different state than the one selected.")
        if self.gstin and not self.state:
            self.state = self.gstin[:2]
        return self


@router.get("/billing")
async def get_billing(user: dict = Depends(require_user)) -> dict:
    rows = await store._select("profiles", {"id": f"eq.{user['id']}", "select": "billing", "limit": "1"})
    return {"billing": (rows[0].get("billing") if rows else None) or {}, "states": invoices.STATES}


@router.put("/billing")
async def save_billing(body: BillingIn, user: dict = Depends(require_user)) -> dict:
    data = {k: v.strip() for k, v in body.model_dump().items()}
    await store._update("profiles", {"id": f"eq.{user['id']}"}, {"billing": data})
    return {"billing": data}


@router.get("/invoices")
async def my_invoices(user: dict = Depends(require_user)) -> dict:
    """Paid payments with their invoices (issued now for older payments, once
    seller details are set up)."""
    payments = await store._select(
        "payments",
        {"user_id": f"eq.{user['id']}", "amount": "gt.0", "select": "id,order_id,user_id,plan,amount,currency,created_at",
         "order": "created_at.desc", "limit": "200"},
    )
    out = []
    for p in payments:
        inv = None
        try:
            inv = await invoices.create_for_payment(p)
        except AdminStoreError:
            pass
        out.append({**p, "invoice_number": inv["number"] if inv else None})
    return {"invoices": out, "available": bool(await invoices.seller_ready())}


@router.get("/invoices/{payment_id}/pdf")
async def my_invoice_pdf(payment_id: str, user: dict = Depends(require_user)) -> Response:
    rows = await store._select(
        "payments", {"id": f"eq.{payment_id}", "user_id": f"eq.{user['id']}", "select": "*", "limit": "1"}
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Payment not found.")
    inv = await invoices.create_for_payment(rows[0])
    if not inv:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invoices aren't available yet. Please try again later.")
    pdf = await run_in_threadpool(invoices.render_pdf, inv)
    name = inv["number"].replace("/", "-") + ".pdf"
    return Response(pdf, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{name}"'})


# ── Referrals ───────────────────────────────────────────────────────
class ClaimIn(BaseModel):
    code: str = Field(..., min_length=4, max_length=32)


@router.get("/referral")
async def my_referral(user: dict = Depends(require_user)) -> dict:
    return await referrals.summary(user)


@router.post("/referral/claim")
async def claim_referral(body: ClaimIn, user: dict = Depends(require_user)) -> dict:
    return await referrals.claim(user, body.code)


# ── Student verification ────────────────────────────────────────────
class StudentStartIn(BaseModel):
    email: str = Field(..., max_length=254)


class StudentCodeIn(BaseModel):
    code: str = Field(..., max_length=12)


@router.get("/student")
async def student_status(user: dict = Depends(require_user)) -> dict:
    return await students.status(user["id"])


@router.post("/student/start")
async def student_start(body: StudentStartIn, user: dict = Depends(require_user)) -> dict:
    return await students.start(user, body.email)


@router.post("/student/confirm")
async def student_confirm(body: StudentCodeIn, user: dict = Depends(require_user)) -> dict:
    return await students.confirm(user, body.code)
