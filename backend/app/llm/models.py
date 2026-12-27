"""Structured output the LLM must return. Anything that does not match is rejected as a whole."""

from typing import Literal

from pydantic import BaseModel, FiniteFloat, field_validator


class TradeRequest(BaseModel):
    ticker: str
    side: Literal["buy", "sell"]
    quantity: FiniteFloat


class WatchlistChange(BaseModel):
    ticker: str
    action: Literal["add", "remove"]


class LLMReply(BaseModel):
    message: str
    trades: list[TradeRequest] = []
    watchlist_changes: list[WatchlistChange] = []

    @field_validator("message")
    @classmethod
    def message_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("message is blank")
        return value
