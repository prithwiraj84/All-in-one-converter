"""Admin panel API.

Used by the dashboard's "Admin Panel" section. Every section endpoint requires
a signed-in user (Supabase session bearer token) whose confirmed email is in
ADMIN_EMAILS — see `require_admin`. While ADMIN_EMAILS is blank the endpoints
404 to hide the panel. `client-error` is intentionally public (the frontend
posts JS errors there) and rate-limited by the global limiter.

Data management (users, files, conversions, teams, API keys, payments, site
settings) goes through `admin_store`. Destructive actions are written to the
admin log with the acting admin's email.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import Response
from pydantic import BaseModel, Field, field_validator, model_validator
from starlette.concurrency import run_in_threadpool

from app.config import settings
from app.core import admin_store, app_settings, coupons, invoices, logbuffer, plans, referrals, revenue, students, supa
from app.core import email as email_mod
from app.core.quota import require_admin
from app.core.sysstats import system_stats
from app.services import site_icon_service

router = APIRouter(prefix="/api/admin", tags=["admin"])

_UUID = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
_EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")


def _uuid(value: str, what: str = "id") -> str:
    if not _UUID.match(value or ""):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Invalid {what}.")
    return value


def _audit(admin: dict, message: str) -> None:
    logbuffer.push_external("info", "admin", f"{admin.get('email')}: {message}")


def _integrations() -> dict:
    return {
        "environment": settings.environment,
        "supabase": supa.is_configured(),
        "gemini": bool(settings.gemini_api_key),
        "anthropic": bool(settings.anthropic_api_key),
        "razorpay": settings.razorpay_enabled,
        "tesseract": True,  # bundled binaries in the image
    }


def _limits() -> dict:
    return {
        "max_concurrent_jobs": settings.max_concurrent_jobs,
        "max_concurrent_heavy": settings.max_concurrent_heavy,
        "job_queue_timeout_seconds": settings.job_queue_timeout_seconds,
        "rate_limit_per_minute": settings.rate_limit_per_minute,
        "retention_free_minutes": settings.file_retention_minutes,
        "retention_paid_minutes": settings.paid_retention_minutes,
        "whisper_model": settings.whisper_model,
        "max_upload_mb": settings.max_upload_mb,
    }


# ── Public: frontend error reporting ────────────────────────────────
class ClientError(BaseModel):
    message: str
    source: str | None = None
    level: str | None = "error"


@router.post("/client-error")
async def client_error(body: ClientError) -> dict:
    if settings.admin_enabled:  # only buffer when the panel can read it
        prefix = f"{body.source}: " if body.source else ""
        logbuffer.push_external(body.level or "error", "frontend", prefix + body.message)
    return {"ok": True}


# ── Monitoring ──────────────────────────────────────────────────────
@router.get("/overview")
async def overview(_: dict = Depends(require_admin)) -> dict:
    return {
        "stats": await supa.admin_overview(),
        "system": await run_in_threadpool(system_stats),
        "supabase_system": await supa.supabase_metrics(),
        "integrations": _integrations(),
        "limits": _limits(),
    }


@router.get("/tools")
async def tools(_: dict = Depends(require_admin)) -> dict:
    return {"tools": await supa.admin_tool_usage()}


@router.get("/system")
async def system(_: dict = Depends(require_admin)) -> dict:
    return {
        "system": await run_in_threadpool(system_stats),
        "supabase_system": await supa.supabase_metrics(),
        "limits": _limits(),
        "integrations": _integrations(),
    }


@router.get("/logs")
async def logs(
    _: dict = Depends(require_admin),
    scope: str = "backend",
    level: str = "ALL",
    limit: int = 300,
) -> dict:
    return {"logs": logbuffer.recent_logs(limit=min(max(limit, 1), 600), level=level, scope=scope)}


@router.get("/hf-logs")
async def hf_logs(_: dict = Depends(require_admin), kind: str = "run") -> dict:
    from app.core import hf

    return await hf.space_logs(kind=kind)


@router.get("/observability")
async def observability(_: dict = Depends(require_admin)) -> dict:
    """Sentry status + live request metrics for the Observability tab."""
    from app.core import observability as obs

    return await run_in_threadpool(obs.admin_snapshot)


# ── Users ───────────────────────────────────────────────────────────
_PLAN_KEY = re.compile(r"^[a-z][a-z0-9_-]{1,23}$")


def _check_plan(value: str | None) -> str | None:
    if value is not None and not _PLAN_KEY.match(value):
        raise ValueError("Unknown plan.")
    return value


async def _require_plan(plan: str | None) -> None:
    """Plan names are checked against a fresh catalog, so a just-created plan works."""
    if plan is None:
        return
    await plans.load(force=True)
    if not plans.exists(plan):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY, f"Unknown plan. Choose one of: {', '.join(plans.snapshot())}."
        )


class UserCreateIn(BaseModel):
    email: str
    name: str | None = Field(None, max_length=80)
    password: str | None = Field(None, min_length=6, max_length=72)
    plan: str = "free"
    days: int | None = Field(None, ge=1, le=3650)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip().lower()
        if not _EMAIL.match(v):
            raise ValueError("Enter a valid email address.")
        return v

    @field_validator("plan")
    @classmethod
    def _plan(cls, v: str) -> str:
        return _check_plan(v) or "free"

    @field_validator("name", "password")
    @classmethod
    def _blank_to_none(cls, v: str | None) -> str | None:
        return v.strip() or None if isinstance(v, str) else v


class UserUpdateIn(BaseModel):
    name: str | None = Field(None, max_length=80)
    email: str | None = None
    plan: str | None = None
    days: int | None = Field(None, ge=1, le=3650)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str | None) -> str | None:
        if v is None:
            return None
        v = v.strip().lower()
        if not _EMAIL.match(v):
            raise ValueError("Enter a valid email address.")
        return v

    @field_validator("plan")
    @classmethod
    def _plan(cls, v: str | None) -> str | None:
        return _check_plan(v)


@router.get("/users")
async def list_users(
    _: dict = Depends(require_admin), q: str | None = None, plan: str | None = None, limit: int = 100, offset: int = 0
) -> dict:
    return {"users": await admin_store.list_users(q, plan, limit, offset)}


@router.post("/users", status_code=status.HTTP_201_CREATED)
async def create_user(body: UserCreateIn, admin: dict = Depends(require_admin)) -> dict:
    await _require_plan(body.plan)
    user = await admin_store.create_user(body.email, body.name, body.password, body.plan, body.days)
    _audit(admin, f"{'invited' if user['invited'] else 'created'} user {body.email} ({body.plan})")
    return user


@router.get("/users/{user_id}")
async def get_user(user_id: str, _: dict = Depends(require_admin)) -> dict:
    return await admin_store.get_user(_uuid(user_id, "user id"))


@router.patch("/users/{user_id}")
async def update_user(user_id: str, body: UserUpdateIn, admin: dict = Depends(require_admin)) -> dict:
    changes = body.model_dump(exclude_none=True)
    if not changes:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Nothing to update.")
    await _require_plan(body.plan)
    profile = await admin_store.update_user(_uuid(user_id, "user id"), **changes)
    _audit(admin, f"updated user {profile.get('email') or user_id}: {', '.join(sorted(changes))}")
    return profile


@router.delete("/users/{user_id}")
async def delete_user(user_id: str, admin: dict = Depends(require_admin)) -> dict:
    if user_id == admin.get("id"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You can't delete your own admin account.")
    await admin_store.delete_user(_uuid(user_id, "user id"))
    _audit(admin, f"deleted user {user_id}")
    return {"ok": True}


# ── Files & conversions ─────────────────────────────────────────────
@router.get("/files")
async def list_files(
    _: dict = Depends(require_admin), q: str | None = None, user_id: str | None = None, limit: int = 100, offset: int = 0
) -> dict:
    uid = _uuid(user_id, "user id") if user_id else None
    return {"files": await admin_store.list_files(q, uid, limit, offset)}


@router.delete("/files/expired")
async def delete_expired_files(admin: dict = Depends(require_admin)) -> dict:
    removed = await admin_store.delete_expired_files()
    _audit(admin, f"deleted {removed} expired file record(s)")
    return {"deleted": removed}


@router.delete("/files/{file_id}")
async def delete_file(file_id: str, admin: dict = Depends(require_admin)) -> dict:
    if not await admin_store.delete_file(_uuid(file_id, "file id")):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found.")
    _audit(admin, f"deleted file record {file_id}")
    return {"ok": True}


@router.get("/conversions")
async def list_conversions(
    _: dict = Depends(require_admin), q: str | None = None, user_id: str | None = None, limit: int = 100, offset: int = 0
) -> dict:
    uid = _uuid(user_id, "user id") if user_id else None
    return {"conversions": await admin_store.list_conversions(q, uid, limit, offset)}


@router.delete("/conversions/{conversion_id}")
async def delete_conversion(conversion_id: str, admin: dict = Depends(require_admin)) -> dict:
    if not await admin_store.delete_conversion(_uuid(conversion_id, "conversion id")):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversion not found.")
    _audit(admin, f"deleted conversion {conversion_id}")
    return {"ok": True}


# ── Teams, API keys, payments ───────────────────────────────────────
class TeamRenameIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)


@router.get("/teams")
async def list_teams(_: dict = Depends(require_admin)) -> dict:
    return {"teams": await admin_store.list_teams()}


@router.patch("/teams/{team_id}")
async def rename_team(team_id: str, body: TeamRenameIn, admin: dict = Depends(require_admin)) -> dict:
    await admin_store.rename_team(_uuid(team_id, "team id"), body.name.strip())
    _audit(admin, f"renamed team {team_id} to {body.name.strip()!r}")
    return {"ok": True}


@router.delete("/teams/{team_id}")
async def delete_team(team_id: str, admin: dict = Depends(require_admin)) -> dict:
    if not await admin_store.delete_team(_uuid(team_id, "team id")):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Team not found.")
    _audit(admin, f"deleted team {team_id}")
    return {"ok": True}


@router.delete("/teams/{team_id}/members/{member_id}")
async def remove_team_member(team_id: str, member_id: str, admin: dict = Depends(require_admin)) -> dict:
    if not await admin_store.remove_team_member(_uuid(team_id, "team id"), _uuid(member_id, "member id")):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Member not found.")
    _audit(admin, f"removed member {member_id} from team {team_id}")
    return {"ok": True}


@router.get("/api-keys")
async def list_api_keys(_: dict = Depends(require_admin), q: str | None = None) -> dict:
    return {"keys": await admin_store.list_api_keys(q)}


@router.post("/api-keys/{key_id}/revoke")
async def revoke_api_key(key_id: str, admin: dict = Depends(require_admin)) -> dict:
    await admin_store.revoke_api_key(_uuid(key_id, "key id"))
    _audit(admin, f"revoked API key {key_id}")
    return {"ok": True}


@router.delete("/api-keys/{key_id}")
async def delete_api_key(key_id: str, admin: dict = Depends(require_admin)) -> dict:
    if not await admin_store.delete_api_key(_uuid(key_id, "key id")):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "API key not found.")
    _audit(admin, f"deleted API key {key_id}")
    return {"ok": True}


@router.get("/payments")
async def list_payments(_: dict = Depends(require_admin), limit: int = 200, offset: int = 0) -> dict:
    """Read-only: payment records are financial history and are never edited."""
    return await admin_store.list_payments(limit, offset)


# ── Coupons ─────────────────────────────────────────────────────────
class CouponIn(BaseModel):
    """Every setting of a discount coupon. Amounts are in paise (₹1 = 100)."""

    code: str
    description: str = Field("", max_length=200)
    discount_type: str = "percent"  # percent | fixed
    discount_value: int = Field(..., ge=1)
    max_discount: int | None = Field(None, ge=100)  # cap for percent coupons
    plans: list[str] = Field(default_factory=list)  # empty = every paid plan
    starts_at: datetime | None = None
    expires_at: datetime | None = None
    max_redemptions: int | None = Field(None, ge=1, le=1_000_000)
    max_per_user: int | None = Field(1, ge=1, le=1000)
    first_purchase_only: bool = False
    allowed_emails: list[str] = Field(default_factory=list, max_length=500)
    auto_apply: bool = False
    active: bool = True
    students_only: bool = False

    @field_validator("code")
    @classmethod
    def _code(cls, v: str) -> str:
        v = coupons.normalize_code(v)
        if not coupons.CODE_RE.match(v):
            raise ValueError("Use 3–32 letters, numbers, - or _ (for example DIWALI20).")
        return v

    @field_validator("discount_type")
    @classmethod
    def _type(cls, v: str) -> str:
        if v not in ("percent", "fixed"):
            raise ValueError("Choose a percentage or a fixed amount.")
        return v

    @field_validator("plans")
    @classmethod
    def _plans(cls, v: list[str]) -> list[str]:
        out = list(dict.fromkeys(p.strip().lower() for p in v if p and p.strip()))
        if not out or any(not _PLAN_KEY.match(p) for p in out):
            raise ValueError("Pick at least one paid plan.")
        return out

    @field_validator("allowed_emails")
    @classmethod
    def _emails(cls, v: list[str]) -> list[str]:
        out: list[str] = []
        for e in v:
            e = e.strip().lower()
            if not e:
                continue
            if not _EMAIL.match(e):
                raise ValueError(f"{e} isn't a valid email address.")
            if e not in out:
                out.append(e)
        return out

    @field_validator("starts_at", "expires_at")
    @classmethod
    def _aware(cls, v: datetime | None) -> datetime | None:
        return v.replace(tzinfo=timezone.utc) if v and v.tzinfo is None else v

    @model_validator(mode="after")
    def _consistent(self) -> "CouponIn":
        if self.discount_type == "percent":
            if self.discount_value > 100:
                raise ValueError("A percentage discount can be at most 100%.")
        else:
            self.max_discount = None  # only meaningful for percentages
            if self.discount_value < 100:
                raise ValueError("A fixed discount must be at least ₹1.")
        if self.starts_at and self.expires_at and self.expires_at <= self.starts_at:
            raise ValueError("The end date must be after the start date.")
        return self

    def to_row(self) -> dict:
        row = self.model_dump()
        for k in ("starts_at", "expires_at"):
            row[k] = row[k].isoformat() if row[k] else None
        return row


class CouponPatch(BaseModel):
    """Partial update (e.g. just pausing); merged with the stored coupon and re-validated."""

    model_config = {"extra": "forbid"}
    code: str | None = None
    description: str | None = None
    discount_type: str | None = None
    discount_value: int | None = None
    max_discount: int | None = None
    plans: list[str] | None = None
    starts_at: datetime | None = None
    expires_at: datetime | None = None
    max_redemptions: int | None = None
    max_per_user: int | None = None
    first_purchase_only: bool | None = None
    allowed_emails: list[str] | None = None
    auto_apply: bool | None = None
    active: bool | None = None
    students_only: bool | None = None


@router.get("/coupons")
async def list_coupons(_: dict = Depends(require_admin)) -> dict:
    await plans.load()
    return {
        "coupons": await coupons.admin_list(),
        "prices": {k: plans.resolve(k)["price"] for k in plans.paid_keys()},
        "plan_names": {k: plans.name(k) for k in plans.paid_keys()},
    }


async def _coupon_plans(body: CouponIn) -> dict:
    """The row to store, with its plans checked against the current paid plans."""
    await plans.load(force=True)
    paid = plans.paid_keys()
    bad = [p for p in body.plans if p not in paid]
    if bad:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"Pick at least one paid plan — {', '.join(bad)} can't be discounted.",
        )
    row = body.to_row()
    row["plans"] = [p for p in paid if p in body.plans]
    return row


@router.post("/coupons", status_code=status.HTTP_201_CREATED)
async def create_coupon(body: CouponIn, admin: dict = Depends(require_admin)) -> dict:
    coupon = await coupons.admin_create(await _coupon_plans(body))
    _audit(admin, f"created coupon {coupon['code']} ({coupons.label(coupon)})")
    return coupon


@router.patch("/coupons/{coupon_id}")
async def update_coupon(coupon_id: str, body: CouponPatch, admin: dict = Depends(require_admin)) -> dict:
    current = await coupons.get(_uuid(coupon_id, "coupon id"))
    if not current:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Coupon not found.")
    # Fields sent explicitly (even as null, e.g. clearing an end date) replace the stored ones.
    changes = body.model_dump(exclude_unset=True)
    keep = {k: current[k] for k in CouponIn.model_fields if k in current}
    merged = CouponIn(**{**keep, **changes})
    coupon = await coupons.admin_update(coupon_id, await _coupon_plans(merged))
    _audit(admin, f"updated coupon {coupon['code']}: {', '.join(sorted(changes)) or 'no changes'}")
    return coupon


@router.delete("/coupons/{coupon_id}")
async def delete_coupon(coupon_id: str, admin: dict = Depends(require_admin)) -> dict:
    if not await coupons.admin_delete(_uuid(coupon_id, "coupon id")):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Coupon not found.")
    _audit(admin, f"deleted coupon {coupon_id}")
    return {"ok": True}


@router.get("/coupons/{coupon_id}/redemptions")
async def coupon_redemptions(coupon_id: str, _: dict = Depends(require_admin)) -> dict:
    return {"redemptions": await coupons.admin_redemptions(_uuid(coupon_id, "coupon id"))}


# ── Plans ───────────────────────────────────────────────────────────


class PlanIn(BaseModel):
    """Every setting of a plan. Price in paise (₹1 = 100); sizes in MB."""

    key: str | None = None  # only on create; fixed afterwards
    name: str = Field(..., min_length=1, max_length=40)
    description: str = Field("", max_length=200)
    price: int = Field(0, ge=0, le=10_000_000)
    period_days: int = Field(30, ge=1, le=3650)
    max_file_mb: int = Field(..., ge=1, le=102_400)
    storage_mb: int = Field(..., ge=1, le=10_485_760)
    daily_tasks: int | None = Field(None, ge=1, le=1_000_000)  # None = unlimited
    retention_minutes: int = Field(..., ge=5, le=43_200)  # 5 minutes … 30 days
    show_ads: bool = False
    api_access: bool = False
    team_access: bool = False
    features: list[str] = Field(default_factory=list, max_length=12)
    cta: str = Field("", max_length=30)
    badge: str = Field("", max_length=24)
    visible: bool = True
    purchasable: bool = True
    sort_order: int = Field(0, ge=0, le=1000)
    compare_to: str | None = None  # plan to compare with for a "Save X%" badge

    @field_validator("key")
    @classmethod
    def _key(cls, v: str | None) -> str | None:
        if v is None:
            return None
        v = v.strip().lower()
        if not _PLAN_KEY.match(v):
            raise ValueError("Plan ID: 2–24 lowercase letters, numbers, - or _, starting with a letter (e.g. starter).")
        return v

    @field_validator("name", "description", "cta", "badge")
    @classmethod
    def _trim(cls, v: str) -> str:
        return v.strip()

    @field_validator("features")
    @classmethod
    def _features(cls, v: list[str]) -> list[str]:
        out = [f.strip() for f in v if f and f.strip()]
        if any(len(f) > 80 for f in out):
            raise ValueError("Each pricing-card line can be at most 80 characters.")
        return out

    @model_validator(mode="after")
    def _consistent(self) -> "PlanIn":
        if 0 < self.price < 100:
            raise ValueError("A paid plan must cost at least ₹1.")
        if self.price == 0:
            self.purchasable = False  # nothing to pay for; admins grant it from Users
        return self

    def to_row(self) -> dict:
        row = self.model_dump()
        row.pop("key")
        return row


class PlanPatch(BaseModel):
    model_config = {"extra": "forbid"}
    name: str | None = None
    description: str | None = None
    price: int | None = None
    period_days: int | None = None
    max_file_mb: int | None = None
    storage_mb: int | None = None
    daily_tasks: int | None = None
    retention_minutes: int | None = None
    show_ads: bool | None = None
    api_access: bool | None = None
    team_access: bool | None = None
    features: list[str] | None = None
    cta: str | None = None
    badge: str | None = None
    visible: bool | None = None
    purchasable: bool | None = None
    sort_order: int | None = None
    compare_to: str | None = None


class ReorderIn(BaseModel):
    keys: list[str] = Field(..., min_length=1, max_length=200)


def _plan_key(key: str) -> str:
    if not _PLAN_KEY.match(key or ""):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid plan ID.")
    return key


@router.get("/plans")
async def list_plans(_: dict = Depends(require_admin)) -> dict:
    return {
        "plans": await plans.admin_list(),
        "currency": settings.razorpay_currency,
        "server_max_upload_mb": settings.max_upload_mb,
    }


@router.post("/plans", status_code=status.HTTP_201_CREATED)
async def create_plan(body: PlanIn, admin: dict = Depends(require_admin)) -> dict:
    if not body.key:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Plan ID: enter an ID such as starter.")
    if body.key == plans.FREE:
        raise HTTPException(status.HTTP_409_CONFLICT, "The Free plan already exists.")
    plan = await plans.admin_create({"key": body.key, **body.to_row()})
    _audit(admin, f"created plan {plan['key']} ({plan['name']})")
    return plan


@router.patch("/plans/{key}")
async def update_plan(key: str, body: PlanPatch, admin: dict = Depends(require_admin)) -> dict:
    current = (await plans.load(force=True)).get(_plan_key(key))
    if not current:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Plan not found.")
    changes = body.model_dump(exclude_unset=True)
    merged = PlanIn(**{**{k: current[k] for k in PlanIn.model_fields if k in current and k != "key"}, **changes})
    if key == plans.FREE and merged.price:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The Free plan must stay free (price ₹0).")
    if merged.compare_to and (merged.compare_to == key or not plans.exists(merged.compare_to)):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Compare with: pick another existing plan.")
    plan = await plans.admin_update(key, merged.to_row())
    _audit(admin, f"updated plan {key}: {', '.join(sorted(changes)) or 'no changes'}")
    return plan


@router.delete("/plans/{key}")
async def delete_plan(key: str, admin: dict = Depends(require_admin)) -> dict:
    await plans.admin_delete(_plan_key(key))
    _audit(admin, f"deleted plan {key}")
    return {"ok": True}


@router.post("/plans/reorder")
async def reorder_plans(body: ReorderIn, admin: dict = Depends(require_admin)) -> dict:
    known = await plans.load(force=True)
    if sorted(body.keys) != sorted(known):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Send every plan ID exactly once.")
    await plans.admin_reorder(body.keys)
    _audit(admin, "reordered plans")
    return {"ok": True}


# ── Revenue & ad revenue ────────────────────────────────────────────
_ADSENSE_STALE = timedelta(hours=6)


async def _sync_adsense_quietly() -> None:
    try:
        await revenue.sync_adsense(days=30)
    except Exception:  # noqa: BLE001 - background refresh; the button shows errors
        logbuffer.push_external("warning", "admin", "automatic AdSense import failed")


@router.get("/revenue")
async def revenue_report(background: BackgroundTasks, _: dict = Depends(require_admin), range: str = "30d") -> dict:
    report = await revenue.report(range if range in revenue.RANGES else "30d")
    last = await revenue.last_adsense_sync() if settings.adsense_api_enabled else None
    report["ads"]["last_sync"] = last
    if settings.adsense_api_enabled:
        last_ts = datetime.fromisoformat(last.replace("Z", "+00:00")) if last else None
        if not last_ts or datetime.now(timezone.utc) - last_ts > _ADSENSE_STALE:
            background.add_task(_sync_adsense_quietly)  # fresh numbers on the next load
    return report


class AdRevenueIn(BaseModel):
    period_start: date
    period_end: date
    amount: int = Field(..., ge=0, le=1_000_000_000)  # paise
    note: str = Field("", max_length=200)

    @model_validator(mode="after")
    def _range(self) -> "AdRevenueIn":
        if self.period_end < self.period_start:
            raise ValueError("The end date must be on or after the start date.")
        if (self.period_end - self.period_start).days > 366:
            raise ValueError("Enter at most one year per entry.")
        return self

    def to_row(self) -> dict:
        return {"period_start": self.period_start.isoformat(), "period_end": self.period_end.isoformat(),
                "amount": self.amount, "note": self.note.strip()}


@router.get("/ad-revenue")
async def list_ad_revenue(_: dict = Depends(require_admin)) -> dict:
    return {
        "entries": await revenue.ad_list(),
        "adsense": {
            "configured": settings.adsense_api_enabled,
            "last_sync": await revenue.last_adsense_sync() if settings.adsense_api_enabled else None,
        },
        "currency": settings.razorpay_currency,
    }


@router.post("/ad-revenue", status_code=status.HTTP_201_CREATED)
async def add_ad_revenue(body: AdRevenueIn, admin: dict = Depends(require_admin)) -> dict:
    entry = await revenue.ad_create(body.to_row())
    _audit(admin, f"added ad revenue {body.amount / 100:.2f} for {body.period_start}–{body.period_end}")
    return entry


@router.patch("/ad-revenue/{entry_id}")
async def edit_ad_revenue(entry_id: str, body: AdRevenueIn, admin: dict = Depends(require_admin)) -> dict:
    entry = await revenue.ad_update(_uuid(entry_id, "entry id"), body.to_row())
    _audit(admin, f"edited ad revenue entry {entry_id}")
    return entry


@router.delete("/ad-revenue/{entry_id}")
async def delete_ad_revenue(entry_id: str, admin: dict = Depends(require_admin)) -> dict:
    if not await revenue.ad_delete(_uuid(entry_id, "entry id")):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Entry not found.")
    _audit(admin, f"deleted ad revenue entry {entry_id}")
    return {"ok": True}


@router.post("/ad-revenue/sync")
async def sync_ad_revenue(admin: dict = Depends(require_admin)) -> dict:
    written = await revenue.sync_adsense(days=90)
    _audit(admin, f"imported {written} day(s) of AdSense earnings")
    return {"imported": written}


# ── Invoices & GST (seller details) ─────────────────────────────────
class BillingSettingsIn(BaseModel):
    legal_name: str = Field("", max_length=120)
    address: str = Field("", max_length=300)
    state: str = Field("", max_length=2)
    gstin: str = Field("", max_length=15)
    pan: str = Field("", max_length=10)
    sac: str = Field("", max_length=8)
    gst_rate: float = Field(18.0, ge=0, le=28)
    invoice_prefix: str = Field("INV", min_length=1, max_length=12)
    email: str = Field("", max_length=254)
    phone: str = Field("", max_length=20)

    @field_validator("legal_name", "address", "email", "phone")
    @classmethod
    def _trim(cls, v: str) -> str:
        return v.strip()

    @field_validator("gstin", "pan")
    @classmethod
    def _upper(cls, v: str) -> str:
        return v.strip().upper()

    @field_validator("invoice_prefix")
    @classmethod
    def _prefix(cls, v: str) -> str:
        v = v.strip().upper()
        if not re.fullmatch(r"[A-Z0-9-]{1,12}", v):
            raise ValueError("Invoice prefix: letters, numbers and - only (e.g. AIO).")
        return v

    @model_validator(mode="after")
    def _consistent(self) -> "BillingSettingsIn":
        if self.state and self.state not in invoices.STATES:
            raise ValueError("Choose your state from the list.")
        if self.gstin:
            if not invoices.gstin_valid(self.gstin):
                raise ValueError("That GSTIN isn't valid — check the 15 characters.")
            self.state = self.state or self.gstin[:2]
            if self.gstin[:2] != self.state:
                raise ValueError("The GSTIN belongs to a different state than the one selected.")
            if not re.fullmatch(r"\d{4,8}", self.sac):
                raise ValueError("With a GSTIN, enter the SAC code for your service (ask your CA).")
        if self.pan and not re.fullmatch(r"[A-Z]{5}\d{4}[A-Z]", self.pan):
            raise ValueError("That PAN isn't valid.")
        if self.email and not _EMAIL.match(self.email):
            raise ValueError("Enter a valid billing email.")
        return self


@router.get("/settings/billing")
async def get_billing_settings(_: dict = Depends(require_admin)) -> dict:
    return {"settings": await app_settings.get("billing"), "states": invoices.STATES}


@router.put("/settings/billing")
async def save_billing_settings(body: BillingSettingsIn, admin: dict = Depends(require_admin)) -> dict:
    saved = await app_settings.save("billing", body.model_dump())
    _audit(admin, "updated invoice / GST details")
    return {"settings": saved, "states": invoices.STATES}


@router.get("/invoices")
async def list_invoices(_: dict = Depends(require_admin), limit: int = 200) -> dict:
    rows = await admin_store._select(
        "invoices",
        {"select": "number,payment_id,user_id,issued_at,buyer,plan,amount,taxable,cgst,sgst,igst,gst_rate,currency",
         "order": "issued_at.desc", "limit": str(min(max(limit, 1), 1000))},
    )
    return {"invoices": rows, "ready": bool(await invoices.seller_ready())}


@router.get("/invoices/{payment_id}/pdf")
async def invoice_pdf(payment_id: str, _: dict = Depends(require_admin)) -> Response:
    pays = await admin_store._select("payments", {"id": f"eq.{payment_id}", "select": "*", "limit": "1"})
    if not pays:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Payment not found.")
    inv = await invoices.create_for_payment(pays[0])
    if not inv:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Fill in your business details in Invoices & GST first.")
    pdf = await run_in_threadpool(invoices.render_pdf, inv)
    name = inv["number"].replace("/", "-") + ".pdf"
    return Response(pdf, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/subscriptions")
async def list_auto_renew(_: dict = Depends(require_admin)) -> dict:
    rows = await admin_store._select(
        "subscriptions",
        {"razorpay_subscription_id": "not.is.null",
         "select": "user_id,plan,status,current_period_end,razorpay_subscription_id,auto_renew,created_at",
         "order": "created_at.desc", "limit": "1000"},
    )
    return {"subscriptions": await admin_store._with_emails(rows)}


# ── Referrals ───────────────────────────────────────────────────────
class ReferralSettingsIn(BaseModel):
    enabled: bool = False
    reward_plan: str = "pro"
    friend_days: int = Field(7, ge=0, le=365)
    referrer_days: int = Field(7, ge=0, le=365)
    trigger: str = "signup"
    monthly_cap: int = Field(10, ge=0, le=1000)
    max_account_age_hours: int = Field(72, ge=1, le=720)

    @field_validator("trigger")
    @classmethod
    def _trigger(cls, v: str) -> str:
        if v not in ("signup", "purchase"):
            raise ValueError("Choose when rewards are given.")
        return v


@router.get("/referrals")
async def list_referrals(_: dict = Depends(require_admin)) -> dict:
    await plans.load()
    return {
        "settings": await app_settings.get("referrals"),
        "referrals": await referrals.admin_list(),
        "plans": [{"key": k, "name": p["name"]} for k, p in plans.snapshot().items() if p["price"] > 0],
    }


@router.put("/settings/referrals")
async def save_referral_settings(body: ReferralSettingsIn, admin: dict = Depends(require_admin)) -> dict:
    await plans.load(force=True)
    plan = plans.get(body.reward_plan)
    if not plan or plan["price"] <= 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Pick a paid plan as the reward.")
    saved = await app_settings.save("referrals", body.model_dump())
    _audit(admin, f"updated referral settings (enabled={body.enabled})")
    return {"settings": saved}


@router.post("/referrals/{ref_id}/reject")
async def reject_referral(ref_id: str, admin: dict = Depends(require_admin)) -> dict:
    await referrals.admin_reject(_uuid(ref_id, "referral id"))
    _audit(admin, f"rejected referral {ref_id}")
    return {"ok": True}


# ── Students ────────────────────────────────────────────────────────
class StudentSettingsIn(BaseModel):
    enabled: bool = False
    domains: list[str] = Field(default_factory=list, max_length=300)
    valid_months: int = Field(12, ge=1, le=48)
    free_plan: str = Field("pro", max_length=40)  # "" = no free plan, coupons only

    @field_validator("domains")
    @classmethod
    def _domains(cls, v: list[str]) -> list[str]:
        out: list[str] = []
        for d in v:
            d = d.strip().lower().lstrip("@")
            if not d:
                continue
            if not re.fullmatch(r"\.?[a-z0-9-]+(\.[a-z0-9-]+)*", d) or "." not in d:
                raise ValueError(f"“{d}” isn't a valid domain ending (e.g. .ac.in or iitb.ac.in).")
            if d not in out:
                out.append(d)
        if not out:
            raise ValueError("Add at least one academic domain ending.")
        return out


@router.get("/students")
async def list_students(_: dict = Depends(require_admin)) -> dict:
    await plans.load()
    return {
        "settings": await app_settings.get("students"),
        "students": await students.admin_list(),
        "plans": [{"key": k, "name": p["name"]} for k, p in plans.snapshot().items() if p["price"] > 0],
    }


@router.put("/settings/students")
async def save_student_settings(body: StudentSettingsIn, admin: dict = Depends(require_admin)) -> dict:
    body.free_plan = body.free_plan.strip()
    if body.free_plan:
        await plans.load(force=True)
        plan = plans.get(body.free_plan)
        if not plan or plan["price"] <= 0:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Pick a paid plan to give students, or none.")
    saved = await app_settings.save("students", body.model_dump())
    _audit(admin, f"updated student settings (enabled={body.enabled}, free plan={body.free_plan or 'none'})")
    return {"settings": saved}


@router.delete("/students/{user_id}")
async def revoke_student(user_id: str, admin: dict = Depends(require_admin)) -> dict:
    await students.admin_revoke(_uuid(user_id, "user id"))
    _audit(admin, f"revoked student status of {user_id}")
    return {"ok": True}


# ── Email delivery ──────────────────────────────────────────────────
class TestEmailIn(BaseModel):
    to: str | None = Field(None, max_length=254)

    @field_validator("to")
    @classmethod
    def _to(cls, v: str | None) -> str | None:
        v = (v or "").strip()
        if v and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", v):
            raise ValueError("Enter a valid email address.")
        return v or None


@router.get("/email")
async def email_status(_: dict = Depends(require_admin)) -> dict:
    return email_mod.delivery_status()


@router.post("/email/test")
async def email_test(body: TestEmailIn, admin: dict = Depends(require_admin)) -> dict:
    to = body.to or admin.get("email")
    if not to:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Enter an address to send the test to.")
    result = await email_mod.send_test(to)
    _audit(admin, f"sent a test email ({'delivered to Resend' if result['sent'] else 'failed'})")
    return result


# ── Tool feedback ───────────────────────────────────────────────────
@router.get("/feedback")
async def tool_feedback(_: dict = Depends(require_admin), days: int = 90) -> dict:
    since = (datetime.now(timezone.utc) - timedelta(days=min(max(days, 1), 365))).isoformat()
    rows = await admin_store._select(
        "tool_feedback",
        {"created_at": f"gte.{since}", "select": "tool,rating,reason,comment,user_id,created_at",
         "order": "created_at.desc", "limit": "50000"},
    )
    tools: dict[str, dict] = {}
    for r in rows:
        t = tools.setdefault(r["tool"], {"tool": r["tool"], "up": 0, "down": 0, "reasons": {}})
        if r["rating"] > 0:
            t["up"] += 1
        else:
            t["down"] += 1
            if r.get("reason"):
                t["reasons"][r["reason"]] = t["reasons"].get(r["reason"], 0) + 1
    summary = sorted(
        ({**t, "total": t["up"] + t["down"], "satisfaction": t["up"] / (t["up"] + t["down"])} for t in tools.values()),
        key=lambda t: (t["satisfaction"], -t["total"]),
    )
    comments = await admin_store._with_emails([dict(r) for r in rows if r.get("comment")][:100])
    return {"days": days, "total": len(rows), "tools": summary, "comments": comments}


# ── Site settings (name, colors, icon, announcement, installed app) ─
class AnnouncementIn(BaseModel):
    enabled: bool = False
    text: str = Field("", max_length=200)
    link: str = Field("", max_length=300)
    tone: str = "info"

    @field_validator("link")
    @classmethod
    def _link(cls, v: str) -> str:
        v = v.strip()
        # Only on-site paths or http(s) links — never javascript: or data: URLs.
        if v and not (v.startswith("/") and not v.startswith("//") or re.match(r"^https?://", v)):
            raise ValueError("Link must start with https:// or / (a page on this site).")
        return v

    @field_validator("tone")
    @classmethod
    def _tone(cls, v: str) -> str:
        if v not in ("info", "success", "warning"):
            raise ValueError("Tone must be info, success or warning.")
        return v


class SiteSettingsIn(BaseModel):
    site_name: str = Field(..., min_length=1, max_length=60)
    short_name: str = Field(..., min_length=1, max_length=30)
    tagline: str = Field("", max_length=120)
    description: str = Field("", max_length=300)
    contact_email: str
    theme_color: str
    background_color: str
    announcement: AnnouncementIn = AnnouncementIn()

    @field_validator("contact_email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip()
        if not _EMAIL.match(v):
            raise ValueError("Enter a valid contact email.")
        return v

    @field_validator("theme_color", "background_color")
    @classmethod
    def _color(cls, v: str) -> str:
        if not _COLOR.match(v.strip()):
            raise ValueError("Colors must look like #2563EB.")
        return v.strip().lower()


@router.get("/site")
async def get_site_settings(_: dict = Depends(require_admin)) -> dict:
    return await admin_store.get_site_settings()


@router.put("/site")
async def save_site_settings(body: SiteSettingsIn, admin: dict = Depends(require_admin)) -> dict:
    current = await admin_store.get_site_settings()
    # The icon is managed by its own upload endpoint, so keep the current one.
    saved = await admin_store.save_site_settings({**body.model_dump(), "icon": current.get("icon")})
    _audit(admin, "updated site settings")
    return saved


@router.post("/site/icon")
async def upload_site_icon(file: UploadFile = File(...), admin: dict = Depends(require_admin)) -> dict:
    raw = await file.read(site_icon_service.MAX_BYTES + 1)
    current = await admin_store.get_site_settings()
    try:
        icons = await run_in_threadpool(site_icon_service.render_icons, raw, current["background_color"])
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc

    # A new folder per upload, so browsers and phones never keep a stale icon.
    version = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    for name, (data, content_type) in icons.items():
        await admin_store.upload_public_asset(f"icons/{version}/{name}", data, content_type)
    previous = current.get("icon") or {}
    saved = await admin_store.save_site_settings(
        {**current, "icon": {"version": version, "base_url": admin_store.public_asset_url(f"icons/{version}")}}
    )
    if previous.get("version"):
        await admin_store.delete_public_prefix(f"icons/{previous['version']}")
    _audit(admin, "uploaded a new site icon")
    return saved


@router.delete("/site/icon")
async def reset_site_icon(admin: dict = Depends(require_admin)) -> dict:
    current = await admin_store.get_site_settings()
    previous = current.get("icon") or {}
    saved = await admin_store.save_site_settings({**current, "icon": None})
    if previous.get("version"):
        await admin_store.delete_public_prefix(f"icons/{previous['version']}")
    _audit(admin, "reset the site icon to the default")
    return saved
