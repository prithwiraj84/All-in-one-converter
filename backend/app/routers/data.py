"""CSV / JSON / Excel conversion endpoint."""
from __future__ import annotations

from fastapi import APIRouter, File, Form, UploadFile

from app.core.dependencies import run_job
from app.schemas.jobs import JobResult
from app.services import data_service

router = APIRouter(prefix="/api/data", tags=["data"])


@router.post("/convert", response_model=JobResult)
async def convert(files: list[UploadFile] = File(...), target: str = Form("xlsx")):
    return await run_job(
        files, allowed_exts={".csv", ".tsv", ".json", ".xlsx"}, cache_options={"target": target},
        runner=lambda jid, paths, out: data_service.convert(jid, paths[0], out, target=target),
    )
