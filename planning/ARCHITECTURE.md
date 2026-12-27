# Architecture Contract

This is the contract between the engineers building the platform. `PLAN.md` is the specification; this document settles its open points (section 13) and fixes the interfaces between components. Where the two differ, this document wins.

If the contract is wrong or incomplete, message the team lead (`main`) and the affected teammates. Do not diverge silently.

## 1. Ownership

| Owner (agent name) | Files |
| :--- | :--- |
| `backend-engineer` | `backend/app/` except `app/llm/`; `backend/tests/` except `tests/db/` and `tests/llm/`; `backend/pyproject.toml`, `backend/uv.lock` |
| `database-engineer` | `backend/db/`, `backend/tests/db/` |
| `llm-engineer` | `backend/app/llm/`, `backend/tests/llm/` |
| `frontend-engineer` | `frontend/` |
| `integration-tester` | `test/` |
| `devops-engineer` | `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `scripts/`, `db/.gitkeep`, `.gitignore`, `.env.example`, `README.md` |

Everyone shares one working tree. Edit only files you own; ask the owner for other changes. Do not run git commands that change state (commit, stash, checkout, reset, clean).

## 2. Settled decisions

| Plan item | Decision |
| :--- | :--- |
| A1 volume hides schema code | The image mirrors the repo: code in `/app/backend`, volume at `/app/db`, frontend export in `/app/static`. Schema code stays in `backend/db/` |
| A2 volume type | Named volume `finally-data`. The root `db/` is used only when running without Docker |
| A3 prices reset on restart | Accepted for the first version |
| A4, A5, A6 | See sections 4, 5 and 6 below |
| Average cost | Weighted average on buys; unchanged by sells |
| Rounding | Quantity to 4 decimals and cash to 2 after each trade; zero quantity closes the position. Prices are rounded to 2 decimals |
| Atomicity | Cash, position and trade log change in one SQLite transaction |
| Realized P&L | Not included |
| Trading a valid but untracked ticker | `price_unavailable` |
| Portfolio history range | Last 24 hours, oldest first |
| Failed LLM call | Nothing is stored |
| LLM history | Latest 20 messages |
| Proactive watchlist changes | Allowed when relevant to the conversation; trades only when the user asks or agrees |
| Database initialization | At startup |
| Primary keys | `watchlist` and `positions` use `(user_id, ticker)`; no UUID column |
| Missing `OPENROUTER_API_KEY` | App runs normally; only chat returns `llm_error` |
| Node | Node 26 (LTS), `npm ci` |
| Port binding | `127.0.0.1:8000:8000` |
| Cloud deployment | Out of scope |

## 3. Backend modules

Python 3.12, run from `backend/` with `uv run uvicorn app.main:app`. Top-level packages are `app` and `db`. Run a single worker: the price cache is in memory.

### Configuration (`app/config.py`)

Loads the root `.env` without overriding variables that are already set.

| Variable | Default |
| :--- | :--- |
| `DB_PATH` | `<root>/db/finally.db` |
| `STATIC_DIR` | `<root>/static` if it exists, else `<root>/frontend/out` |
| `OPENROUTER_API_KEY`, `LLM_MOCK` | as in the plan |

`<root>` is the parent of `backend/`.

### Database (`backend/db`, stdlib `sqlite3`, synchronous)

Calls are short and made directly on the event loop, which also serializes them. The package has no dependency on `app`.

```python
from db import Database, Position, Trade, Snapshot, ChatMessage  # frozen dataclasses
from db import InsufficientCashError, InsufficientSharesError

class InsufficientCashError(Exception):   # .required: float, .available: float
class InsufficientSharesError(Exception): # .requested: float, .available: float

Position(ticker, quantity, avg_cost, updated_at)
Trade(id, ticker, side, quantity, price, executed_at)
Snapshot(total_value, recorded_at)
ChatMessage(id, role, content, actions, created_at)  # actions: dict | None

class Database:
    def __init__(self, path: str | Path): ...
    def init(self) -> None                      # create parent dir, open, create tables, seed if new
    def close(self) -> None
    def get_cash(self) -> float
    def list_watchlist(self) -> list[str]       # in the order added
    def add_to_watchlist(self, ticker: str) -> bool       # False if already present
    def remove_from_watchlist(self, ticker: str) -> bool  # False if absent
    def list_positions(self) -> list[Position]  # by ticker
    def execute_trade(self, ticker: str, side: str, quantity: float, price: float) -> Trade
    def list_trades(self, limit: int = 100) -> list[Trade]  # newest first
    def add_snapshot(self, total_value: float) -> Snapshot
    def list_snapshots(self, since: datetime) -> list[Snapshot]  # oldest first
    def add_chat_exchange(self, user_message: str, reply: str, actions: dict) -> None  # one transaction
    def list_chat_messages(self, limit: int = 50) -> list[ChatMessage]  # latest N, oldest first
```

Seeding happens only when the user profile does not exist, so a watchlist the user has emptied stays empty after a restart. Inputs reach this layer already validated and normalized.

### Services (`backend/app`, used by the routes and by the LLM code)

```python
# app/errors.py
class AppError(Exception):  # .status: int, .code: str, .message: str

# app/services.py
class TradingService:
    def get_portfolio(self) -> dict                     # GET /api/portfolio body
    def get_watchlist(self) -> dict                     # GET /api/watchlist body
    def execute_trade(self, ticker: str, side: str, quantity: float) -> dict  # trade result, section 4
    def add_ticker(self, ticker: str) -> dict           # watchlist item
    def remove_ticker(self, ticker: str) -> None
```

These methods do all validation (including normalizing tickers) and raise `AppError`. The market data source is behind an abstract interface in `app/market/`, as in the plan.

### LLM (`backend/app/llm`)

Exports `router`, an `APIRouter` with `GET /api/chat` and `POST /api/chat`, which `app/main.py` includes. The router reads `request.app.state.db` (`Database`) and `request.app.state.trading` (`TradingService`), set at startup.

## 4. HTTP API

All timestamps are ISO 8601 UTC with milliseconds: `2026-12-27T10:15:30.500Z`. Percentages are in percent (`1.25` means 1.25%). Errors use the shape and codes in the plan, section 8, including FastAPI validation errors (`422 invalid_request`) and unknown `/api/*` paths (`404 not_found`).

**`GET /api/health`**: `{"status": "ok"}`

**`GET /api/watchlist`**

```json
{"tickers": [{"ticker": "AAPL", "price": 190.12, "previous_price": 190.05, "direction": "up", "change_percent": 0.06, "timestamp": "2026-12-27T10:15:30.500Z"}]}
```

**`POST /api/watchlist`** `{"ticker": "pypl"}`: `201` with one item in the shape above.

**`DELETE /api/watchlist/{ticker}`**: `204`, no body.

**`GET /api/prices/history`** (with `?ticker=`, `history` has only that key)

```json
{"history": {"AAPL": [{"time": "2026-12-27T09:45:30.000Z", "price": 189.9}]}}
```

**`GET /api/portfolio`**

```json
{
  "cash_balance": 8099.0,
  "positions_value": 1901.2,
  "total_value": 10000.2,
  "unrealized_pnl": 0.2,
  "unrealized_pnl_percent": 0.01,
  "positions": [
    {"ticker": "AAPL", "quantity": 10, "avg_cost": 190.1, "current_price": 190.12, "market_value": 1901.2, "unrealized_pnl": 0.2, "unrealized_pnl_percent": 0.01, "weight": 100.0}
  ]
}
```

`weight` is the percentage of `positions_value`; the top-level `unrealized_pnl_percent` is relative to the total cost of the positions (`0` when there are none).

**`POST /api/portfolio/trade`** `{"ticker": "AAPL", "quantity": 10, "side": "buy"}`

```json
{"trade": {"id": "uuid", "ticker": "AAPL", "side": "buy", "quantity": 10, "price": 190.1, "executed_at": "..."}, "cash_balance": 8099.0}
```

`TradingService.execute_trade` returns this same object.

**`GET /api/portfolio/history`**: `{"snapshots": [{"total_value": 10000.0, "recorded_at": "..."}]}`

**`GET /api/chat`**

```json
{"messages": [{"id": "uuid", "role": "assistant", "content": "...", "actions": {"trades": [], "watchlist_changes": []}, "created_at": "..."}]}
```

`actions` is `null` for user messages.

**`POST /api/chat`** `{"message": "..."}` (1 to 4000 characters after trimming)

```json
{
  "message": "Bought 1 AAPL.",
  "actions": {
    "trades": [
      {"ticker": "AAPL", "side": "buy", "quantity": 1, "status": "executed", "price": 190.1},
      {"ticker": "TSLA", "side": "buy", "quantity": 999, "status": "failed", "error": {"code": "insufficient_cash", "message": "..."}}
    ],
    "watchlist_changes": [
      {"ticker": "PYPL", "action": "add", "status": "executed"}
    ]
  }
}
```

`action` is `"add"` or `"remove"`.

## 5. Price stream

`GET /api/stream/prices` sends default (unnamed) events. Each event holds every tracked ticker; one is sent on connect and then about every 500 ms. A ticker missing from an event is no longer tracked.

```text
data: {"prices": [{"ticker": "AAPL", "price": 190.12, "previous_price": 190.05, "direction": "up", "change_percent": 0.06, "timestamp": "..."}]}
```

`direction` is `"up"`, `"down"` or `"flat"`. Tracked but unwatched tickers are included, so clients must filter using the watchlist.

Client behavior:

- Charts update the latest point in place, start a new one every 5 seconds and drop points older than 30 minutes
- Total value and P&L are recomputed from live prices; refetch the portfolio after a trade or a chat reply with actions
- Connection dot follows `readyState`; when `CLOSED`, the client reconnects itself after a short delay
- The first watchlist ticker is selected on load. Rows in the positions table are clickable too. If the selected ticker stops being tracked, select the first watchlist ticker

## 6. LLM mock mode

With `LLM_MOCK=true`, the first whole word matched below (checked in this order, ignoring case) decides the reply. Mock actions go through the same execution path as real ones.

| Word | Result |
| :--- | :--- |
| `fail` | `502 llm_error` |
| `overspend` | Buy 1,000,000 AAPL, which fails with `insufficient_cash` |
| `buy` | Buy 1 AAPL |
| `sell` | Sell 1 AAPL |
| `add` | Add PYPL to the watchlist |
| `remove` | Remove PYPL from the watchlist |
| anything else | Text only |

## 7. Frontend test IDs

Used by the E2E tests as `data-testid`.

| ID | Element |
| :--- | :--- |
| `connection-status` | Header dot, with `data-status` of `connected`, `reconnecting` or `disconnected` |
| `total-value`, `cash-balance` | Header values, formatted like `$10,000.00` |
| `watchlist` | Watchlist panel |
| `watchlist-row-{TICKER}`, `watchlist-price-{TICKER}`, `watchlist-remove-{TICKER}` | Row, price, remove button |
| `watchlist-add-input`, `watchlist-add-button`, `watchlist-error` | Add form and its error |
| `main-chart` | Main chart, with `data-ticker` |
| `heatmap`, `heatmap-tile-{TICKER}` | Heatmap and tiles, with `data-pnl` of `positive`, `negative` or `zero` on tiles |
| `pnl-chart` | Portfolio value chart, with `data-points` set to its number of points |
| `positions-table`, `position-row-{TICKER}`, `position-quantity-{TICKER}` | Positions table |
| `trade-ticker`, `trade-quantity`, `trade-buy`, `trade-sell`, `trade-error` | Trade bar |
| `chat-panel`, `chat-toggle`, `chat-input`, `chat-send`, `chat-loading`, `chat-error` | Chat panel |
| `chat-message-user`, `chat-message-assistant` | One per message |
| `chat-action` | One per action, with `data-status` of `executed` or `failed` |

## 8. Local development

- Backend: `cd backend && uv run uvicorn app.main:app --port 8000`
- Frontend: `cd frontend && npm run dev` (port 3000), with `/api/*` rewritten to `http://127.0.0.1:8000` in development only, because a static export does not support rewrites. Compression must not buffer the SSE stream
- Whole app without Docker: `npm run build` in `frontend/`, then start the backend
- Tests: `cd backend && uv run pytest`; `cd frontend && npm test`; E2E as described in `test/README.md`

Tests must never touch `db/finally.db`; use a temporary `DB_PATH`. Agents testing by hand use their own port, not 8000, and stop only processes they started: backend 8011, LLM 8012, frontend 8013 and 3013, integration 8014, DevOps 8015.
