"""Health and capability checks."""
from __future__ import annotations

import logging
import shutil
import time

from fastapi import APIRouter
from fastapi.responses import JSONResponse

from app import __version__
from app.config import settings
from app.core import supa

logger = logging.getLogger("aio.health")
router = APIRouter(tags=["health"])

# Last successful database heartbeat, reused for a minute so this open endpoint
# can't be used to hammer the database.
_DB_CACHE_SECONDS = 60
_db_cache: dict = {"ts": 0.0, "result": None}


# HEAD too: uptime monitors (e.g. UptimeRobot) check with HEAD by default.
@router.api_route("/health", methods=["GET", "HEAD"])
@router.api_route("/api/health", methods=["GET", "HEAD"])
def health() -> dict:
    """Liveness probe + which optional binaries are available."""
    return {
        "status": "ok",
        "version": __version__,
        "environment": settings.environment,
        "capabilities": {
            "ffmpeg": shutil.which(settings.ffmpeg_cmd) is not None,
            "tesseract": shutil.which(settings.tesseract_cmd) is not None,
            "libreoffice": shutil.which(settings.libreoffice_cmd) is not None,
        },
    }


@router.get("/api/health/db")
async def health_db() -> JSONResponse:
    """Database heartbeat — runs a tiny real query so a Free-plan Supabase
    project never pauses for inactivity. Called daily by the keep-warm
    workflow; 503 when Supabase isn't configured or can't be reached."""
    if not supa.is_configured():
        return JSONResponse({"status": "not_configured"}, status_code=503)
    if _db_cache["result"] and time.monotonic() - _db_cache["ts"] < _DB_CACHE_SECONDS:
        return JSONResponse({"status": "ok", "query": _db_cache["result"], "cached": True})
    try:
        result = await supa.heartbeat()
    except Exception:  # noqa: BLE001 - report, don't crash the probe
        logger.warning("database heartbeat failed", exc_info=True)
        return JSONResponse({"status": "error"}, status_code=503)
    _db_cache.update(ts=time.monotonic(), result=result)
    return JSONResponse({"status": "ok", "query": result, "cached": False})
