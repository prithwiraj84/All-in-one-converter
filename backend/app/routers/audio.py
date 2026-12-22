"""Audio conversion endpoint."""
from __future__ import annotations

from fastapi import APIRouter, File, Form, UploadFile

from app.core.dependencies import run_or_enqueue
from app.schemas.jobs import JobResult

router = APIRouter(prefix="/api/audio", tags=["audio"])


@router.post("/convert", response_model=JobResult)
async def convert(files: list[UploadFile] = File(...), target: str = Form("mp3")):
    # Heavy + deterministic → cached, and (when QStash is configured) offloaded to
    # the async queue. Falls back to synchronous processing otherwise.
    return await run_or_enqueue("audio/convert", {"target": target}, files)


@router.post("/trim", response_model=JobResult)
async def trim(files: list[UploadFile] = File(...), start: str = Form(""), end: str = Form("")):
    return await run_or_enqueue("audio/trim", {"start": start, "end": end}, files)


@router.post("/merge", response_model=JobResult)
async def merge(files: list[UploadFile] = File(...)):
    return await run_or_enqueue("audio/merge", {}, files, min_files=2)


@router.post("/remove-noise", response_model=JobResult)
async def remove_noise(files: list[UploadFile] = File(...), strength: str = Form("medium")):
    return await run_or_enqueue("audio/remove-noise", {"strength": strength}, files)
