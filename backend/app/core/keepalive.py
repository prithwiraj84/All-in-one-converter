"""Background loop that keeps the frontend awake on a free host.

Render's free web services sleep after 15 minutes without visitors and need
about a minute to start again. GitHub's scheduled workflows often run hours
late, so this backend (which is always running) requests the site's light
health page every few minutes instead. Set FRONTEND_KEEPALIVE_MINUTES=0 to turn
it off, e.g. on a paid Render plan, which never sleeps.
"""
from __future__ import annotations

import asyncio
import logging

import httpx

from app.config import settings

logger = logging.getLogger("aio.keepalive")

# A sleeping frontend answers only after it has started, so wait long enough.
WAKE_TIMEOUT = 90


def enabled() -> bool:
    """Only the deployed backend pings — never a developer's machine or tests."""
    return settings.frontend_keepalive_minutes > 0 and settings.environment.lower() == "production"


async def ping() -> str | None:
    """Request the frontend once. Returns None when it answered, else the reason."""
    url = f"{settings.app_url.rstrip('/')}/healthz"
    try:
        async with httpx.AsyncClient(timeout=WAKE_TIMEOUT, follow_redirects=True) as client:
            res = await client.get(url)
        return None if res.is_success else f"HTTP {res.status_code}"
    except httpx.HTTPError as exc:
        return type(exc).__name__


async def keepalive_loop() -> None:
    problem: str | None = None
    while True:
        await asyncio.sleep(settings.frontend_keepalive_minutes * 60)
        try:
            latest = await ping()
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001 - never let the loop die
            latest = type(exc).__name__
        # Log changes only, so an outage doesn't fill the admin log.
        if latest and latest != problem:
            logger.warning("frontend keep-awake ping failed: %s", latest)
        elif problem and not latest:
            logger.info("frontend is answering again")
        problem = latest
