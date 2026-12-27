"""Deterministic replies for LLM_MOCK=true. Triggers are defined in ARCHITECTURE.md, section 6."""

import re

from app.llm.client import llm_error
from app.llm.models import LLMReply, TradeRequest, WatchlistChange


def _trade(side: str, quantity: float) -> LLMReply:
    return LLMReply(
        message=f"Placing an order to {side} {quantity:,} AAPL.",
        trades=[TradeRequest(ticker="AAPL", side=side, quantity=quantity)],
    )


def mock_reply(user_message: str) -> LLMReply:
    words = set(re.findall(r"\w+", user_message.lower()))
    if "fail" in words:
        raise llm_error("The AI assistant is unavailable right now. Please try again.")
    if "overspend" in words:
        return _trade("buy", 1_000_000)
    if "buy" in words:
        return _trade("buy", 1)
    if "sell" in words:
        return _trade("sell", 1)
    if "add" in words:
        return LLMReply(
            message="Adding PYPL to your watchlist.",
            watchlist_changes=[WatchlistChange(ticker="PYPL", action="add")],
        )
    if "remove" in words:
        return LLMReply(
            message="Removing PYPL from your watchlist.",
            watchlist_changes=[WatchlistChange(ticker="PYPL", action="remove")],
        )
    return LLMReply(message="This is a mock reply. Ask me to buy, sell, add or remove a ticker.")
