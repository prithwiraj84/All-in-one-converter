"""Small public endpoints: tool feedback, invite-link info, import from a link."""
from __future__ import annotations

import re
from urllib.parse import quote

from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import Response
from pydantic import BaseModel, Field, field_validator

from app.config import settings
from app.core import admin_store as store, plans, referrals, supa, url_import
from app.core.errors import AdminStoreError
from app.core.quota import plan_limits, require_user

router = APIRouter(prefix="/api", tags=["growth"])

FEEDBACK_REASONS = ("wrong_output", "too_slow", "error", "quality", "other", "")


async def _optional_user(request: Request) -> dict | None:
    header = request.headers.get("authorization") or ""
    if not header.lower().startswith("bearer ") or not supa.is_configured():
        return None
    try:
        return await supa.validate_token(header[7:].strip())
    except Exception:  # noqa: BLE001 - feedback works signed out too
        return None


class FeedbackIn(BaseModel):
    tool: str = Field(..., max_length=80)
    rating: int
    reason: str = ""
    comment: str = Field("", max_length=500)

    @field_validator("tool")
    @classmethod
    def _tool(cls, v: str) -> str:
        if not re.fullmatch(r"[a-z0-9][a-z0-9/_-]{0,79}", v):
            raise ValueError("Unknown tool.")
        return v

    @field_validator("rating")
    @classmethod
    def _rating(cls, v: int) -> int:
        if v not in (-1, 1):
            raise ValueError("Rating must be 1 (thumbs up) or -1 (thumbs down).")
        return v

    @field_validator("reason")
    @classmethod
    def _reason(cls, v: str) -> str:
        if v not in FEEDBACK_REASONS:
            raise ValueError("Unknown reason.")
        return v


@router.post("/feedback", status_code=status.HTTP_201_CREATED)
async def send_feedback(body: FeedbackIn, request: Request) -> dict:
    user = await _optional_user(request)
    try:
        await store._request(
            "POST", "/rest/v1/tool_feedback",
            json={"tool": body.tool, "rating": body.rating, "reason": body.reason,
                  "comment": body.comment.strip(), "user_id": user["id"] if user else None},
            prefer="return=minimal",
        )
    except AdminStoreError:
        pass  # never bother the user if feedback can't be stored
    return {"ok": True}


@router.get("/referrals/info")
async def referral_info(code: str) -> dict:
    try:
        return await referrals.public_info(code)
    except AdminStoreError:
        return {"valid": False}


class ImportIn(BaseModel):
    url: str = Field(..., min_length=8, max_length=2000)


@router.post("/import/url")
async def import_from_url(body: ImportIn, user: dict = Depends(require_user)) -> Response:
    """Fetch a public file and hand it to the browser, which then uses it like
    any file picked from the device. Signed-in users only; plan size limit."""
    plan = await supa.effective_plan(user["id"], user.get("email"))
    await plans.load()
    max_bytes = min(plan_limits(plan).max_file_bytes, settings.max_upload_bytes)
    data, filename, ctype = await url_import.fetch(body.url, max_bytes)
    encoded = quote(filename.replace('"', ""))  # headers must be ASCII
    return Response(
        content=data,
        media_type=ctype,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded}", "X-Filename": encoded},
    )
