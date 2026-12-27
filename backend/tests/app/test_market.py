import asyncio
import math
import random
import statistics

import pytest

from app.market import simulator as sim
from app.market.cache import PriceCache
from app.market.simulator import DEFAULT_PARAMS, Simulator, gbm_step, params_for
from app.market.source import MarketDataSource


def make_simulator():
    cache = PriceCache()
    return cache, Simulator(cache, random.Random(42))


def test_simulator_implements_the_interface():
    assert isinstance(make_simulator()[1], MarketDataSource)


def test_gbm_step_matches_the_formula():
    year = sim.TRADING_YEAR
    assert gbm_step(100, 0.1, 0.2, year, 0) == pytest.approx(100 * math.exp(0.08))
    assert gbm_step(100, 0.1, 0.2, year, 1) == pytest.approx(100 * math.exp(0.28))


def test_tracking_gives_an_immediate_price_and_history_ending_at_it():
    cache, simulator = make_simulator()
    simulator.track("AAPL")
    quote = cache.get("AAPL")
    assert quote.price == quote.reference_price == 190.0
    assert quote.change_percent == 0
    history = cache.history("AAPL")
    assert len(history) == 360
    assert history[-1]["price"] == quote.price
    assert len({point["price"] for point in history}) > 10
    assert [p["time"] for p in history] == sorted({p["time"] for p in history})


def test_tracking_twice_keeps_the_price():
    cache, simulator = make_simulator()
    simulator.track("AAPL")
    for _ in range(20):
        simulator.step()
    before = cache.get("AAPL")
    simulator.track("AAPL")
    assert cache.get("AAPL") == before


def test_untracking_drops_the_ticker():
    cache, simulator = make_simulator()
    simulator.track("AAPL")
    simulator.untrack("AAPL")
    simulator.step()
    assert cache.get("AAPL") is None
    assert cache.quotes() == []


def test_unknown_tickers_get_a_stable_seed_price_in_range():
    seeds = {t: params_for(t).seed_price for t in ("PYPL", "BRK.B", "ZZZZZ", "A", "IBM")}
    assert all(50 <= seed <= 300 for seed in seeds.values())
    assert len(set(seeds.values())) == len(seeds)
    # Fixed value: the price must not change between processes.
    assert seeds["PYPL"] == 95.12


def test_prices_stay_valid():
    cache, simulator = make_simulator()
    for ticker in DEFAULT_PARAMS:
        simulator.track(ticker)
    for _ in range(5000):
        simulator.step()
    for quote in cache.quotes():
        assert math.isfinite(quote.price) and quote.price > 0
        assert quote.price == round(quote.price, 2)


def test_tech_stocks_move_together(monkeypatch):
    monkeypatch.setattr(sim, "EVENT_PROBABILITY", 0)
    _, simulator = make_simulator()
    returns = {"AAPL": [], "MSFT": [], "JPM": []}
    for ticker in returns:
        simulator.track(ticker)
    for _ in range(4000):
        before = dict(simulator._prices)
        simulator.step()
        for ticker, series in returns.items():
            series.append(math.log(simulator._prices[ticker] / before[ticker]))
    assert statistics.correlation(returns["AAPL"], returns["MSFT"]) == pytest.approx(0.5, abs=0.06)
    assert statistics.correlation(returns["AAPL"], returns["JPM"]) == pytest.approx(0.25, abs=0.06)


def test_events_move_the_price_2_to_5_percent(monkeypatch):
    monkeypatch.setattr(sim, "EVENT_PROBABILITY", 1)
    _, simulator = make_simulator()
    simulator.track("V")
    for _ in range(50):
        before = simulator._prices["V"]
        simulator.step()
        assert 0.019 < abs(simulator._prices["V"] / before - 1) < 0.051


async def test_run_updates_prices_until_cancelled(monkeypatch):
    monkeypatch.setattr(sim, "UPDATE_INTERVAL", 0.01)
    cache, simulator = make_simulator()
    simulator.track("AAPL")
    started = cache.get("AAPL").timestamp
    task = asyncio.create_task(simulator.run())
    await asyncio.sleep(0.1)
    task.cancel()
    assert cache.get("AAPL").timestamp > started


def test_quote_direction_and_change():
    cache = PriceCache()
    cache.add("AAPL", 200, 200, timestamp=1000)
    assert cache.get("AAPL").direction == "flat"
    cache.update("AAPL", 202.004, 1000.5)
    assert cache.get("AAPL").to_dict() == {
        "ticker": "AAPL",
        "price": 202.0,
        "previous_price": 200,
        "direction": "up",
        "change_percent": 1.0,
        "timestamp": "1970-01-01T00:16:40.500Z",
    }
    cache.update("AAPL", 201, 1001)
    assert cache.get("AAPL").direction == "down"


def test_history_has_one_point_per_5_seconds_and_drops_old_ones():
    cache = PriceCache()
    cache.add("AAPL", 100, 100, timestamp=1000)
    cache.update("AAPL", 101, 1004.9)
    cache.update("AAPL", 102, 1005)
    assert [point["price"] for point in cache.history("AAPL")] == [101, 102]
    for i in range(1, 500):
        cache.update("AAPL", 100 + i, 1005 + 5 * i)
    history = cache.history("AAPL")
    assert len(history) == 360
    assert history[-1]["price"] == 599
