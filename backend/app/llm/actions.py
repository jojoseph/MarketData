"""Executes the actions requested by the LLM. Each one succeeds or fails on its own."""

from app.errors import AppError
from app.llm.models import LLMReply, TradeRequest, WatchlistChange
from app.services import TradingService


def execute_actions(reply: LLMReply, trading: TradingService) -> dict:
    # Watchlist changes come first so that a newly added ticker can be traded
    changes = [_change_watchlist(change, trading) for change in reply.watchlist_changes]
    trades = [_trade(trade, trading) for trade in reply.trades]
    return {"trades": trades, "watchlist_changes": changes}


def _change_watchlist(change: WatchlistChange, trading: TradingService) -> dict:
    result = {"ticker": change.ticker.strip().upper(), "action": change.action}
    try:
        if change.action == "add":
            trading.add_ticker(change.ticker)
        else:
            trading.remove_ticker(change.ticker)
    except AppError as exc:
        return result | _failed(exc)
    return result | {"status": "executed"}


def _trade(request: TradeRequest, trading: TradingService) -> dict:
    result = {
        "ticker": request.ticker.strip().upper(),
        "side": request.side,
        "quantity": request.quantity,
    }
    try:
        trade = trading.execute_trade(request.ticker, request.side, request.quantity)["trade"]
    except AppError as exc:
        return result | _failed(exc)
    return result | {"quantity": trade["quantity"], "status": "executed", "price": trade["price"]}


def _failed(exc: AppError) -> dict:
    return {"status": "failed", "error": {"code": exc.code, "message": exc.message}}
