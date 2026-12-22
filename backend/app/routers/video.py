"""Video conversion endpoint."""
from __future__ import annotations

from fastapi import APIRouter, File, Form, UploadFile

from app.core.dependencies import run_or_enqueue
from app.schemas.jobs import JobResult

router = APIRouter(prefix="/api/video", tags=["video"])


@router.post("/convert", response_model=JobResult)
async def convert(files: list[UploadFile] = File(...), target: str = Form("mp4")):
    # Heavy + deterministic → cached, and (when QStash is configured) offloaded to
    # the async queue. Falls back to synchronous processing otherwise.
    return await run_or_enqueue("video/convert", {"target": target}, files)


@router.post("/compress", response_model=JobResult)
async def compress(
    files: list[UploadFile] = File(...),
    level: str = Form("balanced"),
    resolution: str = Form("keep"),
    target_mb: float = Form(0),
):
    return await run_or_enqueue(
        "video/compress", {"level": level, "resolution": resolution, "target_mb": target_mb}, files
    )


@router.post("/trim", response_model=JobResult)
async def trim(files: list[UploadFile] = File(...), start: str = Form(""), end: str = Form("")):
    return await run_or_enqueue("video/trim", {"start": start, "end": end}, files)


@router.post("/merge", response_model=JobResult)
async def merge(files: list[UploadFile] = File(...)):
    return await run_or_enqueue("video/merge", {}, files, min_files=2)


@router.post("/mute", response_model=JobResult)
async def mute(files: list[UploadFile] = File(...)):
    return await run_or_enqueue("video/mute", {}, files)


@router.post("/burn-subtitles", response_model=JobResult)
async def burn_subtitles(
    files: list[UploadFile] = File(...), size: str = Form("medium"), position: str = Form("bottom")
):
    return await run_or_enqueue("video/burn-subtitles", {"size": size, "position": position}, files, min_files=2)
