import re

import pytest
from fastapi.testclient import TestClient

from app.main import create_app

TIMESTAMP = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z")


def assert_error(response, status, code):
    assert response.status_code == status
    error = response.json()["error"]
    assert error["code"] == code
    assert error["message"]


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_watchlist_crud(client):
    tickers = client.get("/api/watchlist").json()["tickers"]
    assert [t["ticker"] for t in tickers][:2] == ["AAPL", "GOOGL"]
    assert len(tickers) == 10
    assert set(tickers[0]) == {
        "ticker", "price", "previous_price", "direction", "change_percent", "timestamp",
    }  # fmt: skip
    assert TIMESTAMP.fullmatch(tickers[0]["timestamp"])

    added = client.post("/api/watchlist", json={"ticker": " pypl"})
    assert added.status_code == 201
    assert added.json()["ticker"] == "PYPL"
    assert_error(client.post("/api/watchlist", json={"ticker": "PYPL"}), 409, "already_exists")

    removed = client.delete("/api/watchlist/pypl")
    assert (removed.status_code, removed.content) == (204, b"")
    assert_error(client.delete("/api/watchlist/PYPL"), 404, "not_found")


def test_price_history(client):
    history = client.get("/api/prices/history").json()["history"]
    assert len(history) == 10
    one = client.get("/api/prices/history?ticker=aapl").json()["history"]
    assert list(one) == ["AAPL"]
    assert TIMESTAMP.fullmatch(one["AAPL"][0]["time"])
    assert_error(client.get("/api/prices/history?ticker=PYPL"), 404, "not_found")


def test_trade_updates_portfolio_and_history(client):
    before = len(client.get("/api/portfolio/history").json()["snapshots"])
    assert before == 1  # recorded at startup
    response = client.post(
        "/api/portfolio/trade", json={"ticker": "AAPL", "quantity": 1.5, "side": "buy"}
    )
    assert response.status_code == 200
    body = response.json()
    assert set(body["trade"]) == {"id", "ticker", "side", "quantity", "price", "executed_at"}
    portfolio = client.get("/api/portfolio").json()
    assert portfolio["cash_balance"] == body["cash_balance"] < 10000
    assert portfolio["positions"][0]["quantity"] == 1.5
    snapshots = client.get("/api/portfolio/history").json()["snapshots"]
    assert len(snapshots) == before + 1
    assert TIMESTAMP.fullmatch(snapshots[-1]["recorded_at"])


def test_ai_trade_records_a_snapshot(client):
    response = client.post("/api/chat", json={"message": "buy"})
    assert response.json()["actions"]["trades"][0]["status"] == "executed"
    assert len(client.get("/api/portfolio/history").json()["snapshots"]) == 2


@pytest.mark.parametrize(
    "body",
    [
        "{}",
        "not json",
        '{"ticker": "AAPL", "quantity": NaN, "side": "buy"}',
        '{"ticker": "AAPL", "quantity": Infinity, "side": "buy"}',
        '{"ticker": "AAPL", "quantity": 1e999, "side": "buy"}',
        '{"ticker": "AAPL", "quantity": 1' + "0" * 400 + ', "side": "buy"}',
        '{"ticker": "AAPL", "quantity": 0.00001, "side": "buy"}',
        '{"ticker": "AAPL", "quantity": true, "side": "buy"}',
        '{"ticker": "AAPL", "quantity": "1", "side": "buy"}',
        '{"ticker": "AAPL", "quantity": 1, "side": "hold"}',
        '{"ticker": "123", "quantity": 1, "side": "buy"}',
    ],
)
def test_invalid_trades(client, body):
    response = client.post(
        "/api/portfolio/trade", content=body, headers={"Content-Type": "application/json"}
    )
    assert_error(response, 422, "invalid_request")


def test_trade_errors(client):
    def trade(ticker, side, quantity):
        body = {"ticker": ticker, "side": side, "quantity": quantity}
        return client.post("/api/portfolio/trade", json=body)

    assert_error(trade("AAPL", "buy", 1_000_000), 400, "insufficient_cash")
    assert_error(trade("AAPL", "buy", 1e308), 400, "insufficient_cash")
    assert_error(trade("AAPL", "sell", 1), 400, "insufficient_shares")
    assert_error(trade("PYPL", "buy", 1), 400, "price_unavailable")


def test_unknown_api_paths(client):
    assert_error(client.get("/api/nope"), 404, "not_found")
    assert_error(client.post("/api/nope/deeper"), 404, "not_found")


def test_static_files(client):
    assert "home" in client.get("/").text
    assert client.get("/missing.js").status_code == 404


@pytest.mark.parametrize(
    "path", ["/../secret.txt", "/%2e%2e/secret.txt", "/..%2fsecret.txt", "/..%5csecret.txt"]
)
def test_static_files_do_not_leave_their_directory(client, path):
    response = client.get(path)
    assert response.status_code == 404
    assert "secret" not in response.text.replace("secret.txt", "")


def test_starts_without_a_frontend_build(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.setenv("STATIC_DIR", str(tmp_path / "missing"))
    with TestClient(create_app()) as client:
        assert client.get("/api/health").status_code == 200
        assert_error(client.get("/"), 404, "not_found")


def test_state_survives_a_restart(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "test.db"))
    with TestClient(create_app()) as client:
        trade = {"ticker": "AAPL", "quantity": 1, "side": "buy"}
        client.post("/api/portfolio/trade", json=trade)
        client.delete("/api/watchlist/AAPL")
    with TestClient(create_app()) as client:
        # Held but unwatched, so it must be tracked again.
        assert client.get("/api/portfolio").json()["positions"][0]["current_price"] > 0
        assert len(client.get("/api/watchlist").json()["tickers"]) == 9
