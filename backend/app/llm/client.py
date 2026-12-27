"""Calls the LLM through LiteLLM and OpenRouter."""

import asyncio
import logging
import os

# Stops LiteLLM from downloading its model price list when it is imported
os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")

import litellm  # noqa: E402
from pydantic import ValidationError  # noqa: E402

from app.errors import AppError  # noqa: E402
from app.llm.models import LLMReply  # noqa: E402

MODEL = "openrouter/openai/gpt-oss-120b"
EXTRA_BODY = {"provider": {"order": ["cerebras"]}}
TIMEOUT_SECONDS = 45

litellm.suppress_debug_info = True
logger = logging.getLogger(__name__)


def llm_error(message: str) -> AppError:
    return AppError(502, "llm_error", message)


async def request_reply(messages: list[dict]) -> LLMReply:
    api_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not api_key:
        raise llm_error("AI chat is not configured. Set OPENROUTER_API_KEY in .env and restart.")

    try:
        async with asyncio.timeout(TIMEOUT_SECONDS):
            response = await litellm.acompletion(
                model=MODEL,
                messages=messages,
                response_format=LLMReply,
                reasoning_effort="low",
                extra_body=EXTRA_BODY,
                api_key=api_key,
            )
        content = response.choices[0].message.content
    except TimeoutError:
        logger.warning("LLM call timed out after %s seconds", TIMEOUT_SECONDS)
        raise llm_error("The AI assistant took too long to respond. Please try again.") from None
    except Exception as exc:
        # Provider errors can contain request details, so log only the type and status
        logger.warning(
            "LLM call failed: %s (status %s)", type(exc).__name__, getattr(exc, "status_code", None)
        )
        raise llm_error("The AI assistant is unavailable right now. Please try again.") from None

    try:
        return LLMReply.model_validate_json(content or "")
    except ValidationError as exc:
        logger.warning("LLM reply did not match the schema (%d errors)", exc.error_count())
        raise llm_error(
            "The AI assistant returned an unusable response. Please try again."
        ) from None
