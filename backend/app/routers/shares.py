"""Share links: create / list / revoke (owner) and the public download flow."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse, RedirectResponse
from pydantic import BaseModel, Field, field_validator

from app.core import object_storage, shares
from app.core.quota import require_user
from app.core.storage import resolve_download

router = APIRouter(prefix="/api/shares", tags=["shares"])


class ShareIn(BaseModel):
    download_url: str = Field(..., max_length=2000)
    hours: int = Field(24, ge=1, le=720)
    password: str | None = Field(None, max_length=64)
    max_downloads: int | None = Field(None, ge=1, le=1000)

    @field_validator("password")
    @classmethod
    def _pw(cls, v: str | None) -> str | None:
        v = (v or "").strip()
        if v and len(v) < 4:
            raise ValueError("Use a password of at least 4 characters, or leave it empty.")
        return v or None


class UnlockIn(BaseModel):
    password: str | None = Field(None, max_length=64)


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_share(body: ShareIn, user: dict = Depends(require_user)) -> dict:
    return await shares.create(user["id"], body.download_url, body.hours, body.password, body.max_downloads)


@router.get("")
async def my_shares(user: dict = Depends(require_user)) -> dict:
    return {"links": await shares.list_for(user["id"])}


@router.delete("/{link_id}")
async def revoke_share(link_id: str, user: dict = Depends(require_user)) -> dict:
    await shares.revoke(user["id"], link_id)
    return {"ok": True}


# ── Public ──────────────────────────────────────────────────────────
@router.get("/public/{token}")
async def share_info(token: str) -> dict:
    return await shares.info(token)


@router.post("/public/{token}/unlock")
async def share_unlock(token: str, body: UnlockIn) -> dict:
    return await shares.unlock(token, body.password)


@router.get("/public/{token}/file")
async def share_file(token: str, e: int, t: str):
    row = await shares.redeem(token, e, t)
    path = resolve_download(row["job_id"], row["filename"])
    if path is not None:
        return FileResponse(
            path, filename=row["filename"], media_type="application/octet-stream",
            headers={"Content-Disposition": f'attachment; filename="{row["filename"]}"'},
        )
    # Object storage: a short-lived signed URL straight from the bucket.
    signed = await object_storage.signed_url(object_storage.output_key(row["job_id"], row["filename"]), ttl=120)
    if signed:
        return RedirectResponse(signed, status_code=status.HTTP_302_FOUND)
    raise HTTPException(status.HTTP_410_GONE, "This file has been deleted (files are removed automatically after a while).")
