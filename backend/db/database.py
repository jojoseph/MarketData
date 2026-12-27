import json
import sqlite3
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

from .models import (
    ChatMessage,
    InsufficientCashError,
    InsufficientSharesError,
    Position,
    Snapshot,
    Trade,
)
from .seed import DEFAULT_CASH, DEFAULT_WATCHLIST

USER_ID = "default"
SCHEMA_PATH = Path(__file__).with_name("schema.sql")


def _timestamp(moment: datetime | None = None) -> str:
    """Format as ISO 8601 UTC with milliseconds, so that text order is time order."""
    moment = (moment or datetime.now(UTC)).astimezone(UTC)
    return moment.isoformat(timespec="milliseconds").replace("+00:00", "Z")


class Database:
    """One SQLite connection. Calls must not overlap: make them on the event loop.

    Lists are ordered by rowid (insertion order) because timestamps can be equal.
    """

    def __init__(self, path: str | Path):
        self._path = Path(path)
        self._conn: sqlite3.Connection | None = None

    def init(self) -> None:
        """Open the database, creating and seeding it if it is new."""
        self.close()
        self._path.parent.mkdir(parents=True, exist_ok=True)
        # Startup, requests and shutdown may run on different threads under TestClient.
        self._conn = sqlite3.connect(self._path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
        self._seed()

    def close(self) -> None:
        if self._conn is not None:
            self._conn.close()
            self._conn = None

    def _seed(self) -> None:
        now = _timestamp()
        with self._conn:
            created = self._conn.execute(
                "INSERT OR IGNORE INTO users_profile (id, cash_balance, created_at)"
                " VALUES (?, ?, ?)",
                (USER_ID, DEFAULT_CASH, now),
            ).rowcount
            if created:
                self._conn.executemany(
                    "INSERT INTO watchlist (user_id, ticker, added_at) VALUES (?, ?, ?)",
                    [(USER_ID, ticker, now) for ticker in DEFAULT_WATCHLIST],
                )

    def get_cash(self) -> float:
        row = self._conn.execute(
            "SELECT cash_balance FROM users_profile WHERE id = ?", (USER_ID,)
        ).fetchone()
        return row["cash_balance"]

    def list_watchlist(self) -> list[str]:
        rows = self._conn.execute(
            "SELECT ticker FROM watchlist WHERE user_id = ? ORDER BY rowid", (USER_ID,)
        )
        return [row["ticker"] for row in rows]

    def add_to_watchlist(self, ticker: str) -> bool:
        with self._conn:
            cursor = self._conn.execute(
                "INSERT OR IGNORE INTO watchlist (user_id, ticker, added_at) VALUES (?, ?, ?)",
                (USER_ID, ticker, _timestamp()),
            )
        return cursor.rowcount == 1

    def remove_from_watchlist(self, ticker: str) -> bool:
        with self._conn:
            cursor = self._conn.execute(
                "DELETE FROM watchlist WHERE user_id = ? AND ticker = ?", (USER_ID, ticker)
            )
        return cursor.rowcount == 1

    def list_positions(self) -> list[Position]:
        rows = self._conn.execute(
            "SELECT ticker, quantity, avg_cost, updated_at FROM positions"
            " WHERE user_id = ? ORDER BY ticker",
            (USER_ID,),
        )
        return [Position(**row) for row in rows]

    def execute_trade(self, ticker: str, side: str, quantity: float, price: float) -> Trade:
        """Update cash and position and log the trade, all in one transaction.

        Raises InsufficientCashError or InsufficientSharesError, leaving nothing changed.
        """
        trade = Trade(str(uuid4()), ticker, side, round(quantity, 4), price, _timestamp())
        amount = round(trade.quantity * price, 2)
        with self._conn:
            if side == "buy":
                self._buy(trade, amount)
            else:
                self._sell(trade, amount)
            self._conn.execute(
                "INSERT INTO trades (id, user_id, ticker, side, quantity, price, executed_at)"
                " VALUES (?, ?, ?, ?, ?, ?, ?)",
                (trade.id, USER_ID, ticker, side, trade.quantity, price, trade.executed_at),
            )
        return trade

    def _buy(self, trade: Trade, cost: float) -> None:
        cash = self.get_cash()
        if cost > cash:
            raise InsufficientCashError(required=cost, available=cash)
        self._set_cash(cash - cost)

        quantity, avg_cost = trade.quantity, trade.price
        held = self._get_position(trade.ticker)
        if held:
            quantity = round(held.quantity + trade.quantity, 4)
            total_cost = held.quantity * held.avg_cost + trade.quantity * trade.price
            avg_cost = total_cost / quantity
        self._conn.execute(
            "INSERT OR REPLACE INTO positions (user_id, ticker, quantity, avg_cost, updated_at)"
            " VALUES (?, ?, ?, ?, ?)",
            (USER_ID, trade.ticker, quantity, avg_cost, trade.executed_at),
        )

    def _sell(self, trade: Trade, proceeds: float) -> None:
        held = self._get_position(trade.ticker)
        available = held.quantity if held else 0.0
        if trade.quantity > available:
            raise InsufficientSharesError(requested=trade.quantity, available=available)
        self._set_cash(self.get_cash() + proceeds)

        remaining = round(available - trade.quantity, 4)
        if remaining:
            self._conn.execute(
                "UPDATE positions SET quantity = ?, updated_at = ?"
                " WHERE user_id = ? AND ticker = ?",
                (remaining, trade.executed_at, USER_ID, trade.ticker),
            )
        else:
            self._conn.execute(
                "DELETE FROM positions WHERE user_id = ? AND ticker = ?",
                (USER_ID, trade.ticker),
            )

    def _get_position(self, ticker: str) -> Position | None:
        row = self._conn.execute(
            "SELECT ticker, quantity, avg_cost, updated_at FROM positions"
            " WHERE user_id = ? AND ticker = ?",
            (USER_ID, ticker),
        ).fetchone()
        return Position(**row) if row else None

    def _set_cash(self, cash: float) -> None:
        self._conn.execute(
            "UPDATE users_profile SET cash_balance = ? WHERE id = ?", (round(cash, 2), USER_ID)
        )

    def list_trades(self, limit: int = 100) -> list[Trade]:
        rows = self._conn.execute(
            "SELECT id, ticker, side, quantity, price, executed_at FROM trades"
            " WHERE user_id = ? ORDER BY rowid DESC LIMIT ?",
            (USER_ID, limit),
        )
        return [Trade(**row) for row in rows]

    def add_snapshot(self, total_value: float) -> Snapshot:
        snapshot = Snapshot(total_value, _timestamp())
        with self._conn:
            self._conn.execute(
                "INSERT INTO portfolio_snapshots (id, user_id, total_value, recorded_at)"
                " VALUES (?, ?, ?, ?)",
                (str(uuid4()), USER_ID, snapshot.total_value, snapshot.recorded_at),
            )
        return snapshot

    def list_snapshots(self, since: datetime) -> list[Snapshot]:
        rows = self._conn.execute(
            "SELECT total_value, recorded_at FROM portfolio_snapshots"
            " WHERE user_id = ? AND recorded_at >= ? ORDER BY recorded_at, rowid",
            (USER_ID, _timestamp(since)),
        )
        return [Snapshot(**row) for row in rows]

    def add_chat_exchange(self, user_message: str, reply: str, actions: dict) -> None:
        now = _timestamp()
        with self._conn:
            self._conn.executemany(
                "INSERT INTO chat_messages (id, user_id, role, content, actions, created_at)"
                " VALUES (?, ?, ?, ?, ?, ?)",
                [
                    (str(uuid4()), USER_ID, "user", user_message, None, now),
                    (str(uuid4()), USER_ID, "assistant", reply, json.dumps(actions), now),
                ],
            )

    def list_chat_messages(self, limit: int = 50) -> list[ChatMessage]:
        rows = self._conn.execute(
            "SELECT id, role, content, actions, created_at FROM chat_messages"
            " WHERE user_id = ? ORDER BY rowid DESC LIMIT ?",
            (USER_ID, limit),
        ).fetchall()
        return [
            ChatMessage(
                id=row["id"],
                role=row["role"],
                content=row["content"],
                actions=json.loads(row["actions"]) if row["actions"] else None,
                created_at=row["created_at"],
            )
            for row in reversed(rows)
        ]
