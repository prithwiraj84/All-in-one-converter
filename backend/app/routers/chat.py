"""Follow-up questions for "Chat with PDF".

Opening a document (POST /api/ai/chat/open) counts as one task. Questions about
it are included, so this router sits outside the task quota; the document id is
an unguessable key, and each document has its own question limit.
"""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from app.services import ai_study_service

router = APIRouter(prefix="/api/chat", tags=["ai"])


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(max_length=20_000)


class Question(BaseModel):
    doc_id: str = Field(max_length=64)
    question: str = Field(max_length=4_000)
    history: list[Turn] = Field(default_factory=list, max_length=60)


@router.post("/ask")
async def ask(body: Question) -> dict:
    return await run_in_threadpool(
        ai_study_service.chat_ask, body.doc_id, body.question, [t.model_dump() for t in body.history]
    )
