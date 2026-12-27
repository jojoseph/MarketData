"""Trading and watchlist operations, shared by the REST routes and the AI chat."""

import math
import re

from app.errors import AppError
from app.market.cache import PriceCache
from app.market.source import MarketDataSource
from db import Database, InsufficientCashError, InsufficientSharesError

TICKER_PATTERN = re.compile(r"[A-Z]{1,5}(\.[A-Z])?")


def normalize_ticker(ticker: str) -> str:
    normalized = ticker.strip().upper()
    if not TICKER_PATTERN.fullmatch(normalized):
        raise AppError(
            422,
            "invalid_request",
            "A ticker must be 1 to 5 letters with an optional class suffix, such as BRK.B.",
        )
    return normalized


def _validate_quantity(quantity: float) -> None:
    if not math.isfinite(quantity) or quantity <= 0:
        raise AppError(422, "invalid_request", "Quantity must be greater than zero.")
    if round(quantity, 4) != quantity:
        raise AppError(422, "invalid_request", "Quantity can have at most 4 decimal places.")


def _percent(part: float, whole: float) -> float:
    return round(part / whole * 100, 2) if whole else 0.0


class TradingService:
    def __init__(self, db: Database, cache: PriceCache, source: MarketDataSource):
        self._db = db
        self._cache = cache
        self._source = source

    def track_all(self) -> None:
        """Start prices for every watched or held ticker."""
        for ticker in self._db.list_watchlist():
            self._source.track(ticker)
        for position in self._db.list_positions():
            self._source.track(position.ticker)

    def get_portfolio(self) -> dict:
        rows = []
        total_cost = 0.0
        for position in self._db.list_positions():
            price = self._cache.get(position.ticker).price
            cost = position.quantity * position.avg_cost
            total_cost += cost
            market_value = position.quantity * price
            rows.append(
                {
                    "ticker": position.ticker,
                    "quantity": position.quantity,
                    "avg_cost": round(position.avg_cost, 4),
                    "current_price": price,
                    "market_value": round(market_value, 2),
                    "unrealized_pnl": round(market_value - cost, 2),
                    "unrealized_pnl_percent": _percent(market_value - cost, cost),
                }
            )
        positions_value = round(sum(row["market_value"] for row in rows), 2)
        for row in rows:
            row["weight"] = _percent(row["market_value"], positions_value)
        cash = self._db.get_cash()
        unrealized_pnl = round(sum(row["unrealized_pnl"] for row in rows), 2)
        return {
            "cash_balance": cash,
            "positions_value": positions_value,
            "total_value": round(cash + positions_value, 2),
            "unrealized_pnl": unrealized_pnl,
            "unrealized_pnl_percent": _percent(unrealized_pnl, total_cost),
            "positions": rows,
        }

    def get_watchlist(self) -> dict:
        return {"tickers": [self._cache.get(t).to_dict() for t in self._db.list_watchlist()]}

    def execute_trade(self, ticker: str, side: str, quantity: float) -> dict:
        ticker = normalize_ticker(ticker)
        if side not in ("buy", "sell"):
            raise AppError(422, "invalid_request", 'Side must be "buy" or "sell".')
        _validate_quantity(quantity)
        quote = self._cache.get(ticker)
        if quote is None:
            raise AppError(
                400,
                "price_unavailable",
                f"There is no live price for {ticker}. Add it to the watchlist first.",
            )

        try:
            trade = self._db.execute_trade(ticker, side, quantity, quote.price)
        except InsufficientCashError as exc:
            raise AppError(
                400,
                "insufficient_cash",
                f"This trade needs ${exc.required:,.2f} but only ${exc.available:,.2f} "
                "is available.",
            ) from exc
        except InsufficientSharesError as exc:
            raise AppError(
                400,
                "insufficient_shares",
                f"This trade needs {exc.requested:,.10g} shares of {ticker} but only "
                f"{exc.available:,.10g} are held.",
            ) from exc

        self._untrack_if_unused(ticker)
        self.record_snapshot()
        return {
            "trade": {
                "id": trade.id,
                "ticker": trade.ticker,
                "side": trade.side,
                "quantity": trade.quantity,
                "price": trade.price,
                "executed_at": trade.executed_at,
            },
            "cash_balance": self._db.get_cash(),
        }

    def add_ticker(self, ticker: str) -> dict:
        ticker = normalize_ticker(ticker)
        self._source.track(ticker)
        if not self._db.add_to_watchlist(ticker):
            raise AppError(409, "already_exists", f"{ticker} is already on the watchlist.")
        return self._cache.get(ticker).to_dict()

    def remove_ticker(self, ticker: str) -> None:
        ticker = normalize_ticker(ticker)
        if not self._db.remove_from_watchlist(ticker):
            raise AppError(404, "not_found", f"{ticker} is not on the watchlist.")
        self._untrack_if_unused(ticker)

    def record_snapshot(self) -> None:
        self._db.add_snapshot(self.get_portfolio()["total_value"])

    def _untrack_if_unused(self, ticker: str) -> None:
        held = any(position.ticker == ticker for position in self._db.list_positions())
        if not held and ticker not in self._db.list_watchlist():
            self._source.untrack(ticker)
