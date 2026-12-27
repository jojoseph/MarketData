from abc import ABC, abstractmethod


class MarketDataSource(ABC):
    """Writes prices for the tracked tickers into a PriceCache."""

    @abstractmethod
    def track(self, ticker: str) -> None:
        """Start providing prices for a ticker; does nothing if it is already tracked."""

    @abstractmethod
    def untrack(self, ticker: str) -> None:
        """Stop providing prices for a ticker and drop it from the cache."""

    @abstractmethod
    async def run(self) -> None:
        """Keep prices up to date until cancelled."""
