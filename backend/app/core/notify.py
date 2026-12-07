"""'Your file is ready' emails for long conversions (fire-and-forget)."""
from __future__ import annotations

import asyncio
import logging

from app.core import admin_store as store, email
from app.core.errors import AdminStoreError

logger = logging.getLogger("aio.notify")
_tasks: set[asyncio.Task] = set()  # keep references so tasks aren't garbage-collected


def _kept_for(minutes: int) -> str:
    if minutes % 1440 == 0:
        d = minutes // 1440
        return f"{d} day{'s' if d != 1 else ''}"
    if minutes % 60 == 0:
        h = minutes // 60
        return f"{h} hour{'s' if h != 1 else ''}"
    return f"{minutes} minutes"


async def job_ready(user_id: str, tool: str | None, filename: str | None, retention_minutes: int) -> bool:
    if not email.can_send():
        return False
    try:
        rows = await store._select("profiles", {"id": f"eq.{user_id}", "select": "email,notify_email", "limit": "1"})
    except AdminStoreError:
        return False
    if not rows or not rows[0].get("email") or rows[0].get("notify_email") is False:
        return False
    label = (tool or "your tool").replace("-", " ").replace("/", " ").strip().title()
    return await email.send_job_ready(rows[0]["email"], label, filename, _kept_for(retention_minutes))


def job_ready_bg(user_id: str, tool: str | None, filename: str | None, retention_minutes: int) -> None:
    async def run() -> None:
        try:
            await job_ready(user_id, tool, filename, retention_minutes)
        except Exception:  # noqa: BLE001
            logger.warning("job-ready email failed", exc_info=True)

    try:
        task = asyncio.get_running_loop().create_task(run())
    except RuntimeError:
        return
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
