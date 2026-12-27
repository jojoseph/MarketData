import json
import signal
import threading

from app import stream
from app.market.cache import PriceCache


async def test_events_hold_every_ticker_and_end_on_shutdown(monkeypatch):
    monkeypatch.setattr(stream, "PUSH_INTERVAL", 0.01)
    cache = PriceCache()
    cache.add("AAPL", 190, 190, timestamp=1000)
    cache.add("PYPL", 70, 70, timestamp=1000)
    stopping = threading.Event()
    events = stream.price_events(cache, stopping)

    event = await anext(events)
    assert event.startswith("data: ") and event.endswith("\n\n")
    prices = json.loads(event.removeprefix("data: "))["prices"]
    assert [p["ticker"] for p in prices] == ["AAPL", "PYPL"]

    cache.remove("PYPL")
    assert "PYPL" not in await anext(events)

    stopping.set()
    assert [event async for event in events] == []


def test_exit_signal_ends_streams_and_reaches_the_server():
    received = []
    original = signal.signal(signal.SIGINT, lambda sig, frame: received.append(sig))
    try:
        stopping = threading.Event()
        with stream.end_streams_on_exit(stopping):
            signal.raise_signal(signal.SIGINT)
        assert stopping.is_set()
        assert received == [signal.SIGINT]
    finally:
        signal.signal(signal.SIGINT, original)
