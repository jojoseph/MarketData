import re
import sqlite3
from datetime import UTC, datetime, timedelta, timezone
from threading import Thread

import pytest

from db import Database, InsufficientCashError, InsufficientSharesError
from db import database as database_module

DEFAULT_WATCHLIST = ["AAPL", "GOOGL", "MSFT", "AMZN", "TSLA", "NVDA", "META", "JPM", "V", "NFLX"]
TIMESTAMP = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$")


@pytest.fixture
def path(tmp_path):
    return tmp_path / "nested" / "test.db"


@pytest.fixture
def db(path):
    database = Database(path)
    database.init()
    yield database
    database.close()


def execute(path, sql):
    """Change the database file from outside the Database class."""
    conn = sqlite3.connect(path)
    with conn:
        conn.execute(sql)
    conn.close()


# Initialization and persistence


def test_new_database_is_seeded(db):
    assert db.get_cash() == 10000.0
    assert db.list_watchlist() == DEFAULT_WATCHLIST
    assert db.list_positions() == []
    assert db.list_trades() == []
    assert db.list_chat_messages() == []


def test_state_survives_reopen(db, path):
    db.execute_trade("AAPL", "buy", 10, 190.0)
    db.add_snapshot(10000.0)
    db.add_chat_exchange("hi", "hello", {"trades": []})
    before = (db.list_positions(), db.list_trades(), db.list_chat_messages())
    db.close()

    reopened = Database(path)
    reopened.init()
    assert reopened.get_cash() == 8100.0
    assert (
        reopened.list_positions(),
        reopened.list_trades(),
        reopened.list_chat_messages(),
    ) == before
    assert len(reopened.list_snapshots(datetime.now(UTC) - timedelta(hours=1))) == 1
    reopened.close()


def test_emptied_watchlist_is_not_reseeded(db):
    for ticker in DEFAULT_WATCHLIST:
        db.remove_from_watchlist(ticker)
    db.init()
    assert db.list_watchlist() == []


def test_close_releases_file_and_can_be_repeated(db, path):
    db.init()
    db.close()
    db.close()
    path.unlink()  # fails on Windows if a connection is still open
    assert not path.exists()


def test_usable_from_another_thread(db):
    results = []
    thread = Thread(target=lambda: results.append(db.get_cash()))
    thread.start()
    thread.join()
    assert results == [10000.0]


# Watchlist


def test_watchlist_add_and_remove(db):
    assert db.add_to_watchlist("PYPL") is True
    assert db.add_to_watchlist("PYPL") is False
    assert db.list_watchlist() == [*DEFAULT_WATCHLIST, "PYPL"]
    assert db.remove_from_watchlist("PYPL") is True
    assert db.remove_from_watchlist("PYPL") is False


def test_readded_ticker_moves_to_the_end(db):
    db.remove_from_watchlist("AAPL")
    db.add_to_watchlist("AAPL")
    assert db.list_watchlist() == [*DEFAULT_WATCHLIST[1:], "AAPL"]


# Trades


def test_buy_updates_cash_position_and_log(db):
    trade = db.execute_trade("AAPL", "buy", 10, 190.1)

    assert (trade.ticker, trade.side, trade.quantity, trade.price) == ("AAPL", "buy", 10, 190.1)
    assert TIMESTAMP.match(trade.executed_at)
    assert db.get_cash() == 8099.0
    assert db.list_trades() == [trade]
    [position] = db.list_positions()
    assert (position.ticker, position.quantity, position.avg_cost) == ("AAPL", 10, 190.1)
    assert position.updated_at == trade.executed_at


def test_buys_use_weighted_average_and_sells_keep_it(db):
    db.execute_trade("AAPL", "buy", 10, 100.0)
    db.execute_trade("AAPL", "buy", 30, 120.0)
    assert db.list_positions()[0].avg_cost == pytest.approx(115.0)

    db.execute_trade("AAPL", "sell", 15, 90.0)
    [position] = db.list_positions()
    assert position.quantity == 25
    assert position.avg_cost == pytest.approx(115.0)
    assert db.get_cash() == 10000 - 1000 - 3600 + 1350


def test_selling_everything_deletes_position(db):
    db.execute_trade("AAPL", "buy", 10, 100.0)
    db.execute_trade("AAPL", "sell", 10, 110.0)
    assert db.list_positions() == []
    assert db.get_cash() == 10100.0


def test_full_sell_is_not_blocked_by_float_remainders(db):
    db.execute_trade("AAPL", "buy", 0.1, 100.0)
    db.execute_trade("AAPL", "buy", 0.2, 100.0)
    assert db.list_positions()[0].quantity == 0.3
    db.execute_trade("AAPL", "sell", 0.1, 100.0)
    db.execute_trade("AAPL", "sell", 0.2, 100.0)
    assert db.list_positions() == []


def test_can_spend_exactly_all_cash(db):
    # 33.3333 * 300 is 9999.99; the second cost is 0.01 after rounding.
    db.execute_trade("AAPL", "buy", 33.3333, 300.0)
    assert db.get_cash() == 0.01
    db.execute_trade("V", "buy", 0.0001, 100.0)
    assert db.get_cash() == 0.0


def test_insufficient_cash_changes_nothing(db):
    with pytest.raises(InsufficientCashError) as error:
        db.execute_trade("AAPL", "buy", 100, 100.01)
    assert error.value.required == 10001.0
    assert error.value.available == 10000.0
    assert db.get_cash() == 10000.0
    assert db.list_positions() == []
    assert db.list_trades() == []


def test_selling_more_than_held_changes_nothing(db):
    db.execute_trade("AAPL", "buy", 5, 100.0)
    with pytest.raises(InsufficientSharesError) as error:
        db.execute_trade("AAPL", "sell", 5.0001, 100.0)
    assert error.value.requested == 5.0001
    assert error.value.available == 5
    assert db.get_cash() == 9500.0
    assert db.list_positions()[0].quantity == 5
    assert len(db.list_trades()) == 1


def test_selling_unheld_ticker_fails(db):
    with pytest.raises(InsufficientSharesError) as error:
        db.execute_trade("AAPL", "sell", 1, 100.0)
    assert error.value.available == 0


@pytest.mark.parametrize("side", ["buy", "sell"])
def test_failure_while_logging_rolls_back_cash_and_position(db, path, side):
    db.execute_trade("AAPL", "buy", 10, 100.0)
    before = (db.get_cash(), db.list_positions(), db.list_trades())
    execute(
        path,
        "CREATE TRIGGER fail_trades BEFORE INSERT ON trades"
        " BEGIN SELECT RAISE(ABORT, 'forced failure'); END",
    )
    with pytest.raises(sqlite3.IntegrityError, match="forced failure"):
        db.execute_trade("AAPL", side, 10, 100.0)
    assert (db.get_cash(), db.list_positions(), db.list_trades()) == before

    execute(path, "DROP TRIGGER fail_trades")
    db.execute_trade("AAPL", side, 10, 100.0)


def test_trades_are_newest_first_and_limited(db):
    trades = [db.execute_trade("AAPL", "buy", n, 10.0) for n in (1, 2, 3)]
    assert db.list_trades() == trades[::-1]
    assert db.list_trades(limit=2) == [trades[2], trades[1]]


# Snapshots


def test_snapshots_since_are_oldest_first(db, monkeypatch):
    start = datetime(2026, 1, 1, 12, tzinfo=UTC)
    for minutes in (0, 10, 20):
        stamp = database_module._timestamp(start + timedelta(minutes=minutes))
        with monkeypatch.context() as patch:
            patch.setattr(database_module, "_timestamp", lambda: stamp)
            db.add_snapshot(10000.0 + minutes)

    since = start + timedelta(minutes=10)
    snapshots = db.list_snapshots(since)
    assert [s.total_value for s in snapshots] == [10010.0, 10020.0]
    assert snapshots[0].recorded_at == "2026-01-01T12:10:00.000Z"
    # The same moment in another time zone selects the same rows.
    assert db.list_snapshots(since.astimezone(timezone(timedelta(hours=5)))) == snapshots


def test_add_snapshot_returns_stored_row(db):
    snapshot = db.add_snapshot(10123.45)
    assert TIMESTAMP.match(snapshot.recorded_at)
    assert db.list_snapshots(datetime.now(UTC) - timedelta(minutes=1)) == [snapshot]


# Chat


def test_chat_exchange_round_trip(db):
    actions = {"trades": [{"ticker": "AAPL", "status": "executed"}], "watchlist_changes": []}
    db.add_chat_exchange("Buy AAPL", "Done \u2014 bought", actions)

    user, assistant = db.list_chat_messages()
    assert (user.role, user.content, user.actions) == ("user", "Buy AAPL", None)
    assert (assistant.role, assistant.content) == ("assistant", "Done \u2014 bought")
    assert assistant.actions == actions
    assert TIMESTAMP.match(user.created_at)
    assert user.id != assistant.id


def test_chat_keeps_latest_messages_oldest_first(db, monkeypatch):
    # Equal timestamps must not affect the order.
    monkeypatch.setattr(database_module, "_timestamp", lambda: "2026-01-01T12:00:00.000Z")
    for n in range(30):
        db.add_chat_exchange(f"q{n}", f"a{n}", {})

    expected = [text for n in range(30) for text in (f"q{n}", f"a{n}")]
    assert [m.content for m in db.list_chat_messages()] == expected[-50:]
    assert [m.content for m in db.list_chat_messages(limit=3)] == ["a28", "q29", "a29"]


def test_failed_chat_exchange_stores_nothing(db, path):
    execute(
        path,
        "CREATE TRIGGER fail_reply BEFORE INSERT ON chat_messages WHEN NEW.role = 'assistant'"
        " BEGIN SELECT RAISE(ABORT, 'forced failure'); END",
    )
    with pytest.raises(sqlite3.IntegrityError):
        db.add_chat_exchange("hi", "hello", {})
    assert db.list_chat_messages() == []
