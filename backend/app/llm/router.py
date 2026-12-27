"""Chat endpoints."""

import asyncio
import os
from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, Request
from pydantic import BaseModel, StringConstraints

from app.llm.actions import execute_actions
from app.llm.client import request_reply
from app.llm.mock import mock_reply
from app.llm.prompt import build_messages

HISTORY_LIMIT = 20

router = APIRouter()

# One exchange at a time, so each prompt includes the results of the one before it
_chat_lock = asyncio.Lock()


class ChatRequest(BaseModel):
    message: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)
    ]


@router.get("/api/chat")
async def get_chat(request: Request) -> dict:
    messages = request.app.state.db.list_chat_messages(limit=50)
    return {"messages": [asdict(message) for message in messages]}


@router.post("/api/chat")
async def post_chat(body: ChatRequest, request: Request) -> dict:
    db = request.app.state.db
    trading = request.app.state.trading

    async with _chat_lock:
        if os.environ.get("LLM_MOCK", "").strip().lower() == "true":
            reply = mock_reply(body.message)
        else:
            reply = await request_reply(
                build_messages(
                    trading.get_portfolio(),
                    trading.get_watchlist(),
                    db.list_chat_messages(limit=HISTORY_LIMIT),
                    body.message,
                )
            )
        actions = execute_actions(reply, trading)
        db.add_chat_exchange(body.message, reply.message, actions)

    return {"message": reply.message, "actions": actions}
