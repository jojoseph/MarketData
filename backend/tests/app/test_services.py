import math

import pytest

from app.errors import AppError
from app.services import normalize_ticker


def set_price(cache, ticker, price):
    cache.update(ticker, price, cache.get(ticker).timestamp + 1)


def error_of(function, *args):
    with pytest.raises(AppError) as caught:
        function(*args)
    return caught.value.status, caught.value.code


def test_normalize_ticker():
    assert normalize_ticker(" brk.b ") == "BRK.B"
    for bad in ("", "TOOLONG", "BRK.", "BRK.BB", "A1", "AAPL\nX", "../X"):
        assert error_of(normalize_ticker, bad) == (422, "invalid_request")


def test_buy_and_portfolio_math(trading, cache, db):
    result = trading.execute_trade("aapl", "buy", 10)
    assert result["trade"]["ticker"] == "AAPL"
    assert result["trade"]["price"] == 190.0
    assert result["cash_balance"] == 8100.0
    trading.execute_trade("JPM", "buy", 5)

    set_price(cache, "AAPL", 209)
    portfolio = trading.get_portfolio()
    assert portfolio["cash_balance"] == 7100.0
    assert portfolio["positions_value"] == 3090.0
    assert portfolio["total_value"] == 10190.0
    assert portfolio["unrealized_pnl"] == 190.0
    assert portfolio["unrealized_pnl_percent"] == 6.55  # 190 / 2900
    assert portfolio["positions"][0] == {
        "ticker": "AAPL",
        "quantity": 10,
        "avg_cost": 190.0,
        "current_price": 209,
        "market_value": 2090.0,
        "unrealized_pnl": 190.0,
        "unrealized_pnl_percent": 10.0,
        "weight": 67.64,
    }


def test_empty_portfolio(trading):
    assert trading.get_portfolio() == {
        "cash_balance": 10000.0,
        "positions_value": 0,
        "total_value": 10000.0,
        "unrealized_pnl": 0,
        "unrealized_pnl_percent": 0,
        "positions": [],
    }


def test_sell_at_a_loss(trading, cache):
    trading.execute_trade("AAPL", "buy", 10)
    set_price(cache, "AAPL", 180)
    assert trading.execute_trade("AAPL", "sell", 4)["cash_balance"] == 8820.0
    position = trading.get_portfolio()["positions"][0]
    assert (position["quantity"], position["avg_cost"]) == (6, 190.0)
    assert position["unrealized_pnl"] == -60.0
    trading.execute_trade("AAPL", "sell", 6)
    assert trading.get_portfolio()["positions"] == []
    assert trading.get_portfolio()["total_value"] == 9900.0


def test_rejected_trades_change_nothing(trading):
    trading.execute_trade("AAPL", "buy", 1)
    before = trading.get_portfolio()
    trade = trading.execute_trade
    assert error_of(trade, "AAPL", "buy", 1_000_000) == (400, "insufficient_cash")
    assert error_of(trade, "AAPL", "sell", 1.0001) == (400, "insufficient_shares")
    assert error_of(trade, "MSFT", "sell", 1) == (400, "insufficient_shares")
    assert error_of(trade, "PYPL", "buy", 1) == (400, "price_unavailable")
    assert error_of(trade, "AAPL", "BUY", 1) == (422, "invalid_request")
    assert trading.get_portfolio() == before


@pytest.mark.parametrize("quantity", [0, -1, math.nan, math.inf, -math.inf, 0.00001, 1.23456])
def test_invalid_quantities(trading, quantity):
    assert error_of(trading.execute_trade, "AAPL", "buy", quantity) == (422, "invalid_request")


@pytest.mark.parametrize("quantity", [0.0001, 0.1, 1.2345, 0.3])
def test_fractional_quantities_open_and_close(trading, quantity):
    trading.execute_trade("AAPL", "buy", quantity)
    trading.execute_trade("AAPL", "sell", quantity)
    assert trading.get_portfolio()["positions"] == []


def test_watchlist_add_and_remove(trading, cache):
    item = trading.add_ticker("pypl")
    assert item["ticker"] == "PYPL" and item["price"] > 0
    assert trading.get_watchlist()["tickers"][-1]["ticker"] == "PYPL"
    assert error_of(trading.add_ticker, "PYPL") == (409, "already_exists")
    trading.remove_ticker("PYPL")
    assert cache.get("PYPL") is None
    assert error_of(trading.remove_ticker, "PYPL") == (404, "not_found")


def test_held_ticker_stays_tracked_until_sold(trading, cache):
    trading.execute_trade("AAPL", "buy", 1)
    trading.remove_ticker("AAPL")
    assert cache.get("AAPL") is not None
    assert trading.get_portfolio()["positions"][0]["current_price"] == 190.0
    trading.execute_trade("AAPL", "sell", 1)
    assert cache.get("AAPL") is None


def test_watched_ticker_stays_tracked_after_selling(trading, cache):
    trading.execute_trade("AAPL", "buy", 1)
    trading.execute_trade("AAPL", "sell", 1)
    assert cache.get("AAPL") is not None
