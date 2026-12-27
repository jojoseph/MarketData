"""Simulated prices: correlated geometric Brownian motion with occasional jumps."""

import asyncio
import hashlib
import math
import random
import time
from dataclasses import dataclass

from app.market.cache import HISTORY_INTERVAL, HISTORY_POINTS, PriceCache
from app.market.source import MarketDataSource

UPDATE_INTERVAL = 0.5  # seconds
TRADING_YEAR = 252 * 6.5 * 3600  # seconds

# Share of each move that comes from the market and from the sector. The rest is the ticker's own.
MARKET_WEIGHT = 0.5
SECTOR_WEIGHT = 0.5

EVENT_PROBABILITY = 0.0002  # per ticker and update: about one every 4 minutes for 10 tickers
MIN_PRICE = 0.01


@dataclass(frozen=True)
class TickerParams:
    seed_price: float
    drift: float = 0.05  # per year
    volatility: float = 0.30  # per year
    sector: str | None = None


DEFAULT_PARAMS = {
    "AAPL": TickerParams(190.00, 0.08, 0.25, "tech"),
    "GOOGL": TickerParams(175.00, 0.08, 0.28, "tech"),
    "MSFT": TickerParams(420.00, 0.09, 0.23, "tech"),
    "AMZN": TickerParams(185.00, 0.10, 0.30, "tech"),
    "TSLA": TickerParams(250.00, 0.10, 0.55, "tech"),
    "NVDA": TickerParams(125.00, 0.15, 0.50, "tech"),
    "META": TickerParams(500.00, 0.10, 0.35, "tech"),
    "JPM": TickerParams(200.00, 0.06, 0.20, "finance"),
    "V": TickerParams(275.00, 0.06, 0.18, "finance"),
    "NFLX": TickerParams(650.00, 0.08, 0.35, "tech"),
}


def params_for(ticker: str) -> TickerParams:
    """Known parameters, or a seed price between $50 and $300 derived from the ticker itself."""
    if ticker in DEFAULT_PARAMS:
        return DEFAULT_PARAMS[ticker]
    digest = hashlib.sha256(ticker.encode()).digest()
    cents = 5_000 + int.from_bytes(digest[:8]) % 25_001
    return TickerParams(seed_price=cents / 100)


def gbm_step(price: float, drift: float, volatility: float, seconds: float, z: float) -> float:
    """One step of geometric Brownian motion, where z is a standard normal draw."""
    dt = seconds / TRADING_YEAR
    return price * math.exp((drift - volatility**2 / 2) * dt + volatility * math.sqrt(dt) * z)


class Simulator(MarketDataSource):
    def __init__(self, cache: PriceCache, rng: random.Random | None = None):
        self._cache = cache
        self._rng = rng or random.Random()
        self._prices: dict[str, float] = {}  # unrounded, so that small moves are not lost

    def track(self, ticker: str) -> None:
        if ticker in self._prices:
            return
        params = params_for(ticker)
        self._prices[ticker] = params.seed_price
        self._cache.add(
            ticker,
            price=params.seed_price,
            reference_price=params.seed_price,
            timestamp=time.time(),
            past_prices=self._past_prices(params),
        )

    def untrack(self, ticker: str) -> None:
        self._prices.pop(ticker, None)
        self._cache.remove(ticker)

    async def run(self) -> None:
        while True:
            await asyncio.sleep(UPDATE_INTERVAL)
            self.step()

    def step(self) -> None:
        """Move every tracked ticker by one update interval."""
        now = time.time()
        market = self._rng.gauss()
        sectors: dict[str, float] = {}
        for ticker, price in self._prices.items():
            params = params_for(ticker)
            own_weight_squared = 1 - MARKET_WEIGHT**2
            z = MARKET_WEIGHT * market
            if params.sector:
                if params.sector not in sectors:
                    sectors[params.sector] = self._rng.gauss()
                z += SECTOR_WEIGHT * sectors[params.sector]
                own_weight_squared -= SECTOR_WEIGHT**2
            z += math.sqrt(own_weight_squared) * self._rng.gauss()

            price = gbm_step(price, params.drift, params.volatility, UPDATE_INTERVAL, z)
            if self._rng.random() < EVENT_PROBABILITY:
                price *= 1 + self._rng.choice((-1, 1)) * self._rng.uniform(0.02, 0.05)
            self._prices[ticker] = max(price, MIN_PRICE)
            self._cache.update(ticker, self._prices[ticker], now)

    def _past_prices(self, params: TickerParams) -> list[float]:
        """Walk backwards from the seed price, so that the history ends at the current price."""
        price = params.seed_price
        prices = []
        for _ in range(HISTORY_POINTS - 1):
            price = gbm_step(
                price, -params.drift, params.volatility, HISTORY_INTERVAL, self._rng.gauss()
            )
            prices.append(price)
        return prices[::-1]
