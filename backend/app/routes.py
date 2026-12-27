"""REST routes for prices, portfolio and watchlist.

Handlers are async so that database calls stay on the event loop, which serializes them.
"""

from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from app.errors import AppError
from app.services import normalize_ticker

HISTORY_RANGE = timedelta(hours=24)

router = APIRouter(prefix="/api")


class TradeRequest(BaseModel):
    ticker: str
    quantity: Annotated[float, Field(strict=True)]
    side: Literal["buy", "sell"]


class WatchlistRequest(BaseModel):
    ticker: str


@router.get("/health")
async def health() -> dict:
    return {"status": "ok"}


@router.get("/watchlist")
async def get_watchlist(request: Request) -> dict:
    return request.app.state.trading.get_watchlist()


@router.post("/watchlist", status_code=201)
async def add_to_watchlist(request: Request, body: WatchlistRequest) -> dict:
    return request.app.state.trading.add_ticker(body.ticker)


@router.delete("/watchlist/{ticker}", status_code=204)
async def remove_from_watchlist(request: Request, ticker: str) -> None:
    request.app.state.trading.remove_ticker(ticker)


@router.get("/prices/history")
async def get_price_history(request: Request, ticker: str | None = None) -> dict:
    cache = request.app.state.cache
    if ticker is None:
        tickers = [quote.ticker for quote in cache.quotes()]
    else:
        ticker = normalize_ticker(ticker)
        if cache.get(ticker) is None:
            raise AppError(404, "not_found", f"{ticker} is not being tracked.")
        tickers = [ticker]
    return {"history": {t: cache.history(t) for t in tickers}}


@router.get("/portfolio")
async def get_portfolio(request: Request) -> dict:
    return request.app.state.trading.get_portfolio()


@router.post("/portfolio/trade")
async def trade(request: Request, body: TradeRequest) -> dict:
    return request.app.state.trading.execute_trade(body.ticker, body.side, body.quantity)


@router.get("/portfolio/history")
async def get_portfolio_history(request: Request) -> dict:
    snapshots = request.app.state.db.list_snapshots(datetime.now(UTC) - HISTORY_RANGE)
    return {
        "snapshots": [
            {"total_value": s.total_value, "recorded_at": s.recorded_at} for s in snapshots
        ]
    }
