"""In-memory latest prices and 30 minutes of price history for every tracked ticker."""

from collections import deque
from dataclasses import dataclass

from app.timestamps import to_iso

HISTORY_INTERVAL = 5  # seconds between points
HISTORY_POINTS = 360  # 30 minutes


@dataclass(frozen=True)
class Quote:
    ticker: str
    price: float
    previous_price: float
    reference_price: float
    timestamp: float  # epoch seconds

    @property
    def direction(self) -> str:
        if self.price > self.previous_price:
            return "up"
        if self.price < self.previous_price:
            return "down"
        return "flat"

    @property
    def change_percent(self) -> float:
        return (self.price - self.reference_price) / self.reference_price * 100

    def to_dict(self) -> dict:
        return {
            "ticker": self.ticker,
            "price": self.price,
            "previous_price": self.previous_price,
            "direction": self.direction,
            "change_percent": round(self.change_percent, 2),
            "timestamp": to_iso(self.timestamp),
        }


@dataclass
class _HistoryPoint:
    slot: int  # epoch seconds // HISTORY_INTERVAL
    price: float


class PriceCache:
    """Written by the market data source, read by everything else."""

    def __init__(self) -> None:
        self._quotes: dict[str, Quote] = {}
        self._history: dict[str, deque[_HistoryPoint]] = {}

    def add(
        self,
        ticker: str,
        price: float,
        reference_price: float,
        timestamp: float,
        past_prices: list[float] | None = None,
    ) -> None:
        """Start holding a ticker. `past_prices` are 5 seconds apart, oldest first, ending
        one interval before `timestamp`."""
        price = round(price, 2)
        self._quotes[ticker] = Quote(ticker, price, price, reference_price, timestamp)
        slot = int(timestamp // HISTORY_INTERVAL)
        past = past_prices or []
        points = deque(
            _HistoryPoint(slot - len(past) + i, round(p, 2)) for i, p in enumerate(past)
        )
        points.append(_HistoryPoint(slot, price))
        self._history[ticker] = points

    def update(self, ticker: str, price: float, timestamp: float) -> None:
        price = round(price, 2)
        old = self._quotes[ticker]
        self._quotes[ticker] = Quote(ticker, price, old.price, old.reference_price, timestamp)

        # The newest point follows the live price until its 5-second slot is over.
        points = self._history[ticker]
        slot = int(timestamp // HISTORY_INTERVAL)
        if slot > points[-1].slot:
            points.append(_HistoryPoint(slot, price))
        else:
            points[-1].price = price
        while points[0].slot <= slot - HISTORY_POINTS:
            points.popleft()

    def remove(self, ticker: str) -> None:
        self._quotes.pop(ticker, None)
        self._history.pop(ticker, None)

    def get(self, ticker: str) -> Quote | None:
        return self._quotes.get(ticker)

    def quotes(self) -> list[Quote]:
        return list(self._quotes.values())

    def history(self, ticker: str) -> list[dict]:
        return [
            {"time": to_iso(point.slot * HISTORY_INTERVAL), "price": point.price}
            for point in self._history[ticker]
        ]
