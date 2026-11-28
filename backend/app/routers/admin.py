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
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, Field, field_validator, model_validator
from starlette.concurrency import run_in_threadpool

from app.config import settings
from app.core import admin_store, coupons, logbuffer, supa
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
def _check_plan(value: str | None) -> str | None:
    if value is not None and value not in admin_store.PLANS:
        raise ValueError("Plan must be free, pro or business.")
    return value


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
    plans: list[str] = Field(default_factory=lambda: list(coupons.PAID_PLANS))
    starts_at: datetime | None = None
    expires_at: datetime | None = None
    max_redemptions: int | None = Field(None, ge=1, le=1_000_000)
    max_per_user: int | None = Field(1, ge=1, le=1000)
    first_purchase_only: bool = False
    allowed_emails: list[str] = Field(default_factory=list, max_length=500)
    auto_apply: bool = False
    active: bool = True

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
        if not v or any(p not in coupons.PAID_PLANS for p in v):
            raise ValueError("Pick at least one plan (Pro or Business).")
        return [p for p in coupons.PAID_PLANS if p in v]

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


@router.get("/coupons")
async def list_coupons(_: dict = Depends(require_admin)) -> dict:
    return {"coupons": await coupons.admin_list(), "prices": {p: settings.plan_amount(p) for p in coupons.PAID_PLANS}}


@router.post("/coupons", status_code=status.HTTP_201_CREATED)
async def create_coupon(body: CouponIn, admin: dict = Depends(require_admin)) -> dict:
    coupon = await coupons.admin_create(body.to_row())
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
    coupon = await coupons.admin_update(coupon_id, merged.to_row())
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
