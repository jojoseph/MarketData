# Market Data — AI Trading Workstation

## Project Specification

### 1. Vision

**Market Data** is a visually stunning AI-powered trading workstation that streams live market data, lets users trade a simulated portfolio, and integrates an LLM chat assistant that can analyze positions and execute trades on the user's behalf. It looks and feels like a modern Bloomberg terminal with an AI copilot.

This is the capstone project for an agentic AI coding course. It is built entirely by Coding Agents demonstrating how orchestrated AI agents can produce a production-quality full-stack application. Agents interact through files in `planning/`.

---

### 2. User Experience

#### First Launch

The user runs a single Docker command (or a provided start script). A browser opens to `http://localhost:8000`. No login, no signup. They immediately see:

* A watchlist of 10 default tickers with live-updating prices in a grid
* $10,000 in virtual cash
* A dark, data-rich trading terminal aesthetic
* An AI chat panel ready to assist

#### What the User Can Do

* **Watch prices stream** — prices flash green (uptick) or red (downtick) with subtle CSS animations that fade over ~500ms via CSS transitions
* **View sparkline mini-charts** — last 30 minutes of price action beside each ticker in the watchlist
* **Click a ticker to see a larger detailed chart in the main chart area**
* **Buy and sell shares** — market orders only, instant fill at current price, no fees, no confirmation dialog
* **Monitor their portfolio** — a heatmap (treemap) showing positions sized by weight and colored by P&L, plus a tracking total portfolio value over time
* **View a positions table** — ticker, quantity, average cost, current price, unrealized P&L, % change
* **Chat with the AI assistant** — ask about their portfolio, get analysis, and have the AI execute trades and manage the watchlist through natural language
* **Manage the watchlist** — add/remove tickers manually or via the AI chat

#### Visual Design

* **Dark theme:** backgrounds around `#0d1117` or `#1a1a2e`, muted gray borders, no pure black
* **Price flash animations:** brief green/red background highlight on price change, fading over ~500ms via CSS transitions
* **Connection status indicator:** a small colored dot (`green = connected`, `yellow = reconnecting`, `red = disconnected`) visible in the header
* **Professional, data-dense layout:** inspired by Bloomberg/trading terminals — every pixel earns its place
* **Responsive but desktop-first:** optimized for wide screens, functional on tablet

#### Color Scheme

* **Brand colors:**
  * Accent Yellow: `#ecad0a`
  * Blue Primary: `#209dd7`
  * Purple Secondary: `#753991` (submit buttons)

---

### 3. Architecture Overview

#### Single Container, Single Port

```text
Docker Container (Port 8000)
FastAPI (Python/uv)
  ├─ /api/*          REST endpoints
  ├─ /api/stream/*   SSE streaming
  └─ /*              Static file serving
                     (Next.js export)
SQLite database (volume-mounted)
Background task: market simulator
```

* **Frontend:** Next.js with TypeScript, built as a static export (`output: 'export'`), served by FastAPI as static files
* **Backend:** FastAPI (Python), managed as a `uv` project
* **Database:** SQLite, single file at `db/finally.db`, volume-mounted for persistence
* **Real-time data:** Server-Sent Events (SSE) — simpler than WebSockets, one-way server→client push, works everywhere
* **AI integration:** LiteLLM → OpenRouter (Cerebras for fast inference), with structured outputs for trade execution
* **Market data:** Built-in simulator behind a shared interface; real data via the Massive API is a later phase

#### Why These Choices

| Decision | Rationale |
| :--- | :--- |
| **SSE over WebSockets** | One-way push is all we need; simpler, no bidirectional complexity, universal browser support |
| **Static Next.js export** | Single origin, no CORS issues, one port, one container, simple deployment |
| **SQLite over Postgres** | No auth = no multi-user = no need for a database server; self-contained, zero config |
| **Single Docker container** | Students run one command; no docker-compose for production, no service orchestration |
| **uv for Python** | Fast, modern Python project management; reproducible lockfile; what students should learn |
| **Market orders only** | Eliminates order book, limit order logic, partial fills — dramatically simpler portfolio math |

---

### 4. Directory Structure

```text
finally/
├── frontend/             # Next.js TypeScript project (static export)
├── backend/              # FastAPI uv project (Python)
│   └── db/               # Schema definitions, seed data, migration logic
├── planning/             # Project-wide documentation for agents
│   └── PLAN.md           # This document
├── scripts/              # Start/stop scripts (Docker wrappers)
│   ├── start_mac.sh      # Launch Docker container (macOS/Linux)
│   ├── stop_mac.sh       # Stop Docker container (macOS/Linux)
│   ├── start_windows.ps1 # Launch Docker container (Windows PowerShell)
│   └── stop_windows.ps1  # Stop Docker container (Windows PowerShell)
├── test/                 # Playwright E2E tests + docker-compose.test.yml
├── db/                   # Volume mount target (SQLite file lives here at runtime)
│   └── .gitkeep          # Directory exists in repo; finally.db is gitignored
├── Dockerfile            # Multi-stage build (Node -> Python)
├── docker-compose.yml    # Optional convenience wrapper
├── .env                  # Environment variables (gitignored, .env.example committed)
└── .gitignore
```

#### Key Boundaries

* `frontend/` is a self-contained Next.js project. It knows nothing about Python. It talks to the backend via `/api/*` endpoints and `/api/stream/*` SSE endpoints. Internal structure is up to the Frontend Engineer agent.
* `backend/` is a self-contained uv project with its own `pyproject.toml`. It owns all server logic including database initialization, schema, seed data, API routes, SSE streaming, market data, and LLM integration. Internal structure is up to the Backend/Market Data agents.
* `backend/db/` contains schema SQL definitions and seed logic. The backend lazily initializes the database on first request — creating tables and seeding default data if the SQLite file doesn't exist or is empty.
* `db/` at the top level is the runtime volume mount point. The SQLite file (`db/finally.db`) is created here by the backend and persists across container restarts via Docker volume.
* `planning/` contains project-wide documentation. The Architect agent produces `ARCHITECTURE.md` here, which all other agents reference as the contract.
* `test/` contains Playwright E2E tests and supporting infrastructure (e.g., `docker-compose.test.yml`). Unit tests live within `frontend/` and `backend/` respectively, following each framework's conventions.
* `scripts/` contains start/stop scripts that wrap Docker commands.

---

### 5. Environment Variables

```bash
# Required: OpenRouter API key for LLM chat functionality
OPENROUTER_API_KEY=your-openrouter-api-key-here

# Later phase: Massive (Polygon.io) API key for real market data
# Not used in the first version, which always runs the built-in simulator
MASSIVE_API_KEY=

# Optional: Set to "true" for deterministic mock LLM responses (testing)
LLM_MOCK=false
```

#### Behavior

* The first version always uses the built-in market simulator and ignores `MASSIVE_API_KEY`. The later Massive phase uses it to select the data source (see section 6).
* If `LLM_MOCK=true` → backend returns deterministic mock LLM responses (for E2E tests).
* The backend reads `.env` from the project root (mounted into the container or read via `docker --env-file`).

---

### 6. Market Data

#### One Interface, Simulator First

The first version ships with the simulator only, implemented behind an abstract market data interface. All downstream code (SSE streaming, price cache, frontend) depends on that interface rather than on the simulator, so the Massive client can be added in a later phase without changing it.

#### Simulator

* **Generates prices using geometric Brownian motion (GBM)** with configurable drift and volatility per ticker
* **Updates at ~500ms intervals**
* **Correlated moves across tickers** (e.g., tech stocks move together)
* **Occasional random "events"** — sudden 2-5% moves on a ticker for drama
* **Starts from realistic seed prices** (e.g., AAPL ~$190, GOOGL ~$175, etc.)
* **Runs as an in-process background task** — no external dependencies

#### Shared Price Cache

* **A single background task** (the simulator) writes to an in-memory price cache
* **The cache covers all tracked tickers** — every ticker that is on the watchlist or held as a position, so removing a held ticker from the watchlist does not stop its price updates
* **The cache holds the latest price, previous price, reference price, and timestamp** for each ticker
* **Daily change %** is `(price - reference_price) / reference_price * 100`. The reference price is the simulator's seed price
* **SSE streams** read from this cache and push updates to connected clients
* **This architecture supports future multi-user scenarios** without changes to the data layer

#### Price History

* **In-memory rolling buffer** alongside the price cache: one point every 5 seconds for the last 30 minutes (360 points per ticker)
* **Served by** `GET /api/prices/history`; the frontend loads it once for the sparklines and main chart, then appends live SSE prices
* **Simulator:** generates 30 minutes of history whenever it starts tracking a ticker, so charts are populated immediately
* **Not persisted:** the buffer is rebuilt when the backend restarts

#### SSE Streaming

* **Endpoint:** `GET /api/stream/prices`
* **Long-lived SSE connection;** client uses native `EventSource` API
* **Server pushes price updates** for all tracked tickers at a regular cadence (~500ms)
* **Each SSE event contains** ticker, price, previous price, timestamp, change direction, and daily change %
* **Client handles reconnection automatically** (`EventSource` has built-in retry)

#### Later Phase: Massive API

Not part of the first version. This phase adds a second implementation of the market data interface:

* **Selection:** a non-empty `MASSIVE_API_KEY` selects Massive; otherwise the simulator is used
* **REST API polling (not WebSocket)** for all tracked tickers (the union of watched and held tickers), on a configurable interval, parsed into the same format as the simulator
* **Reference price** is the previous close
* **Price history** starts empty and fills as prices are polled, to limit API calls
* **Unknown tickers:** tickers that Massive has no data for are rejected with `unknown_ticker`
* **Before starting:** check the current plan limits and name the exact endpoint. Polling every ticker in one call needs a multi-ticker snapshot endpoint, which free plans may not include, and free data may be end-of-day only. Set the polling interval from the result

---

### 7. Database

#### SQLite with Lazy Initialization

The backend checks for the SQLite database on startup (or first request). If the file doesn't exist or tables are missing, it creates the schema and seeds default data. This means:

* **No separate migration step**
* **No manual database setup**
* **Fresh Docker volumes start with a clean, seeded database automatically**

#### Schema

All tables except `users_profile` include a `user_id` column defaulting to `"default"`; in `users_profile`, the `id` column is the user ID. This is hardcoded for now (single-user) but enables future multi-user support without schema migration.

##### `users_profile` — User state (cash balance)

* `id` TEXT PRIMARY KEY (default: `"default"`)
* `cash_balance` REAL (default: `10000.0`)
* `created_at` TEXT (ISO timestamp)

##### `watchlist` — Tickers the user is watching

* `id` TEXT PRIMARY KEY (UUID)
* `user_id` TEXT (default: `"default"`)
* `ticker` TEXT
* `added_at` TEXT (ISO timestamp)
* `UNIQUE` constraint on `(user_id, ticker)`

##### `positions` — Current holdings

* `id` TEXT PRIMARY KEY (UUID)
* `user_id` TEXT (default: `"default"`)
* `ticker` TEXT
* `quantity` REAL
* `avg_cost` REAL
* `updated_at` TEXT (ISO timestamp)

##### `trades` — Trade history (append-only log)

* `id` TEXT PRIMARY KEY (UUID)
* `user_id` TEXT (default: `"default"`)
* `ticker` TEXT
* `side` TEXT (`"buy"` or `"sell"`, lowercase everywhere: database, API, and LLM output)
* `quantity` REAL
* `price` REAL
* `executed_at` TEXT (ISO timestamp)

##### `portfolio_snapshots` — Portfolio value snapshots over time

* `id` TEXT PRIMARY KEY (UUID)
* `user_id` TEXT (default: `"default"`)
* `total_value` REAL
* `recorded_at` TEXT (ISO timestamp)

A background task records a snapshot at startup, every 30 seconds, and immediately after each trade.

##### `chat_messages` — Conversation history with LLM

* `id` TEXT PRIMARY KEY (UUID)
* `user_id` TEXT (default: `"default"`)
* `role` TEXT (`"user"` or `"assistant"`)
* `content` TEXT
* `actions` TEXT (JSON — trades executed, watchlist changes made; null for user messages)
* `created_at` TEXT (ISO timestamp)

#### Default Seed Data

* **One user profile:** `id="default"`, `cash_balance=10000.0`
* **Ten watchlist entries:** `AAPL`, `GOOGL`, `MSFT`, `AMZN`, `TSLA`, `NVDA`, `META`, `JPM`, `V`, `NFLX`

---

### 8. API Endpoints

#### Market Data

| Method | Path | Description |
| :--- | :--- | :--- |
| **GET** | `/api/stream/prices` | SSE stream of live price updates |
| **GET** | `/api/prices/history` | Last 30 minutes of prices for all tracked tickers; optional `?ticker=AAPL` returns just one |

#### Portfolio

| Method | Path | Description |
| :--- | :--- | :--- |
| **GET** | `/api/portfolio` | Current positions, cash balance, total value, unrealized P&L |
| **POST** | `/api/portfolio/trade` | Execute a trade: `{ticker, quantity, side}` |
| **GET** | `/api/portfolio/history` | Portfolio value snapshots over time (for P&L chart) |

#### Watchlist

| Method | Path | Description |
| :--- | :--- | :--- |
| **GET** | `/api/watchlist` | Current watchlist tickers with latest prices |
| **POST** | `/api/watchlist` | Add a ticker: `{ticker}` |
| **DELETE** | `/api/watchlist/{ticker}` | Remove a ticker |

#### Chat

| Method | Path | Description |
| :--- | :--- | :--- |
| **GET** | `/api/chat` | Latest 50 chat messages, oldest first, including their actions |
| **POST** | `/api/chat` | Send a message: `{message}`, receive the LLM reply and action results as JSON (see section 9) |

#### System

| Method | Path | Description |
| :--- | :--- | :--- |
| **GET** | `/api/health` | Health check (for Docker/deployment) |

#### Validation Rules

These apply equally to manual actions and to actions requested by the LLM.

* **Tickers** are trimmed and uppercased, then must be 1–5 letters with an optional class suffix (e.g., `BRK.B`)
* **Unknown tickers:** the simulator accepts any validly formatted ticker and assigns a seed price between $50 and $300 that is always the same for that ticker
* **New watchlist tickers** get a price immediately, without waiting for the next price update
* **Trades** require a ticker with a live price, so it must be on the watchlist or already held
* **Quantity** must be greater than zero; fractional shares are allowed, up to 4 decimal places
* **Side** must be `"buy"` or `"sell"`
* **Selling an entire position** deletes its row from `positions`

#### Error Responses

All errors use the same shape:

```json
{
  "error": {
    "code": "insufficient_cash",
    "message": "This trade needs $1,900.00 but only $1,200.00 is available."
  }
}
```

| Status | Codes | When |
| :--- | :--- | :--- |
| **400** | `insufficient_cash`, `insufficient_shares`, `unknown_ticker`, `price_unavailable` | The request is well-formed but cannot be carried out |
| **404** | `not_found` | Removing a ticker that is not on the watchlist, or requesting history for an untracked ticker |
| **409** | `already_exists` | Adding a ticker that is already on the watchlist |
| **422** | `invalid_request` | Missing or malformed fields |
| **502** | `llm_error` | The LLM call failed or returned an unusable response |

---

### 9. LLM Integration

When writing code to make calls to LLMs, use the `cerebras` skill to use LiteLLM via OpenRouter to the `openrouter/openai/gpt-oss-120b` model with Cerebras as the inference provider. Structured Outputs should be used to interpret the results.

There is an `OPENROUTER_API_KEY` in the `.env` file in the project root.

#### How It Works

When the user sends a chat message, the backend:

1. **Loads the user's current portfolio context** (cash, positions with P&L, watchlist with live prices, total portfolio value)
2. **Loads recent conversation history** from the `chat_messages` table
3. **Constructs a prompt** with a system message, portfolio context, conversation history, and the user's new message
4. **Calls the LLM via LiteLLM → OpenRouter**, requesting structured output, using the `cerebras` skill
5. **Parses the structured response**
6. **Auto-executes any watchlist changes, then any trades,** specified in the response, so a newly added ticker can be traded straight away
7. **Stores the user message, the reply, and the result of each action** (including failures) in `chat_messages`
8. **Returns the reply and action results** as a single JSON response

#### Response Format

`POST /api/chat` returns one JSON response once the LLM call and all actions are complete. The frontend shows a loading indicator while it waits.

```json
{
  "message": "Your conversational response to the user",
  "actions": {
    "trades": [],
    "watchlist_changes": []
  }
}
```

* `message`: the full text of the reply
* `actions`: the result of every action. Each item has a `status` of `"executed"` or `"failed"`, plus an `error` if it failed. Both arrays are empty when there were no actions

If the LLM call fails, the endpoint returns the standard `502` error response.

#### Structured Output Schema

The LLM is instructed to respond with JSON matching this schema:

```json
{
  "message": "Your conversational response to the user",
  "trades": [
    {
      "ticker": "AAPL",
      "side": "buy",
      "quantity": 10
    }
  ],
  "watchlist_changes": [
    {
      "ticker": "PYPL",
      "action": "add"
    }
  ]
}
```

* `message` (required): The conversational text shown to the user
* `trades` (optional): Array of trades to auto-execute. Each trade goes through the same validation as manual trades (sufficient cash for buys, sufficient shares for sells)
* `watchlist_changes` (optional): Array of watchlist modifications

#### Auto-Execution

Trades specified by the LLM execute automatically — no confirmation dialog. This is a deliberate design choice:

* It's a simulated environment with fake money, so the stakes are zero
* It creates an impressive, fluid demo experience
* It demonstrates agentic AI capabilities — the core theme of the course

If a trade fails validation (e.g., insufficient cash), the backend does not make a second LLM call. The error is returned in the `actions` object and shown inline in the chat. It is also stored with the message and included in the conversation history, so the LLM can explain it in the next turn.

#### System Prompt Guidance

The LLM should be prompted as "FinAlly, an AI trading assistant" with instructions to:

* Analyze portfolio composition, risk concentration, and P&L
* Suggest trades with reasoning
* Execute trades when the user asks or agrees
* Manage the watchlist proactively
* Be concise and data-driven in responses
* Always respond with valid structured JSON

#### LLM Mock Mode

When `LLM_MOCK=true`, the backend returns deterministic mock responses instead of calling OpenRouter. This enables:

* Fast, free, reproducible E2E tests
* Development without an API key
* CI/CD pipelines

---

### 10. Frontend Design

#### Layout

The frontend is a single-page application with a dense, terminal-inspired layout. The specific component architecture and layout system is up to the Frontend Engineer, but the UI should include these elements:

* **Watchlist panel** — grid/table of watched tickers with: ticker symbol, current price (flashing green/red on change), daily change %, and a sparkline mini-chart (last 30 min)
* **Main chart area** — larger chart for the currently selected ticker, with at minimum price over time. Clicking a ticker in the watchlist selects it here.
* **Portfolio heatmap** — treemap visualization where each rectangle is a position, sized by portfolio weight, colored by P&L (green = profit, red = loss)
* **P&L chart** — line chart showing total portfolio value over time, using data from `portfolio_snapshots`
* **Positions table** — tabular view of all positions: ticker, quantity, avg cost, current price, unrealized P&L, % change
* **Trade bar** — simple input area: ticker field, quantity field, buy button, sell button. Market orders, instant fill
* **AI chat panel** — docked/collapsible sidebar. Message input, scrolling conversation history, loading indicator while waiting for a reply. Trade executions and watchlist changes shown inline as confirmations.
* **Header** — portfolio total value (updating live), connection status indicator, cash balance

#### Technical Notes

* Use `EventSource` for SSE connection to `/api/stream/prices`
* On page load, fetch `/api/chat` to restore the conversation and `/api/prices/history` to fill the charts
* Canvas-based charting library preferred (Lightweight Charts) for performance
* Price flash effect: on receiving a new price, briefly apply a CSS class with background color transition, then remove it
* All API calls go to the same origin (`/api/*`) — no CORS configuration needed
* Tailwind CSS for styling with a custom dark theme

---

### 11. Docker & Deployment

#### Multi-Stage Dockerfile

##### Stage 1: Node 20 slim

* Copy `frontend/`
* `npm install && npm run build` (produces static export)

##### Stage 2: Python 3.12 slim

* Install `uv`
* Copy `backend/`
* `uv sync` (install Python dependencies from lockfile)
* Copy frontend build output into a `static/` directory
* Expose port 8000
* CMD: `uvicorn` serving FastAPI app

FastAPI serves the static frontend files and all API routes on port 8000.

#### Docker Volume

The SQLite database persists via a named Docker volume:

```bash
docker run -v finally-data:/app/db -p 8000:8000 --env-file .env finally
```

The `db/` directory in the project root maps to `/app/db` in the container. The backend writes `finally.db` to this path.

#### Start/Stop Scripts

**`scripts/start_mac.sh`** (macOS/Linux):

* Builds the Docker image if not already built (or if `--build` flag passed)
* Runs the container with the volume mount, port mapping, and `.env` file
* Prints the URL to access the app
* Optionally opens the browser

**`scripts/stop_mac.sh`** (macOS/Linux):

* Stops and removes the running container
* Does NOT remove the volume (data persists)

**`scripts/start_windows.ps1`** / **`scripts/stop_windows.ps1`**:

* PowerShell equivalents for Windows.

All scripts should be idempotent — safe to run multiple times.

#### Optional Cloud Deployment

The container is designed to deploy to AWS App Runner, Render, or any container platform. A Terraform configuration for App Runner may be provided in a `deploy/` directory as a stretch goal, but is not part of the core build.

---

### 12. Testing Strategy

#### Unit Tests (within `frontend/` and `backend/`)

**Backend (pytest):**

* **Market data:** simulator generates valid prices, GBM math is correct, the simulator conforms to the abstract interface
* **Portfolio:** trade execution logic, P&L calculations, edge cases (selling more than owned, buying with insufficient cash, selling at a loss)
* **LLM:** structured output parsing handles all valid schemas, graceful handling of malformed responses, trade validation within chat flow
* **API routes:** correct status codes, response shapes, error handling

**Frontend (React Testing Library or similar):**

* Component rendering with mock data
* Price flash animation triggers correctly on price changes
* Watchlist CRUD operations
* Portfolio display calculations
* Chat message rendering, loading state, and inline action results

#### E2E Tests (in `test/`)

**Infrastructure:** A separate `docker-compose.test.yml` in `test/` that spins up the app container plus a Playwright container. This keeps browser dependencies out of the production image.

**Environment:** Tests run with `LLM_MOCK=true` by default for speed and determinism.

**Key Scenarios:**

* Fresh start: default watchlist appears, $10k balance shown, prices are streaming
* Add and remove a ticker from the watchlist
* Buy shares: cash decreases, position appears, portfolio updates
* Sell shares: cash increases, position updates or disappears
* Portfolio visualization: heatmap renders with correct colors, P&L chart has data points
* AI chat (mocked): send a message, receive a response, trade execution appears inline
* SSE resilience: disconnect and verify reconnection

---

### 13. Review: Questions, Clarifications and Simplifications

*Review of sections 1–12, added 2026-12-23. These are open points, not decisions. Once one is settled, update the relevant section and delete it here.*

#### A. Resolve before building

1. **Volume mount can hide the schema code (4, 11).** `backend/` contains `db/` (schema and seed code), and the volume mounts at `/app/db`. If the Dockerfile copies `backend/` into `/app`, the volume covers that code, and an existing volume keeps serving an old copy after upgrades. *Suggest:* rename the code directory to `backend/database/`, or mount the volume at `/app/data`.
2. **Named volume or project directory? (4, 11)** Section 11 says the root `db/` maps to `/app/db`, but `-v finally-data:/app/db` is a named volume, so nothing appears in the root `db/`. *Suggest:* keep the named volume, and describe root `db/` as being for non-Docker development only.
3. **Simulator prices reset on restart, but positions persist (6, 7).** A holding bought at $230 may reopen at the $190 seed price, causing a sudden jump in P&L and the portfolio chart. *Question:* is this acceptable? If not, save the last price per ticker and resume from it.
4. **Success response shapes are undefined (8).** Errors are fully specified, but the bodies for portfolio, trade, watchlist, price history and portfolio history are not. Frontend and backend agents working in parallel will guess differently. *Suggest:* add one JSON example per endpoint, including the timestamp format.
5. **SSE event format is ambiguous (6).** Is it one event per ticker or one event containing all tickers? *Suggest:* one event with all tracked tickers, sent in full on connect and every ~500ms after that. This also handles reconnection and added or removed tickers without extra logic.
6. **Mock responses are unspecified (9, 12).** The E2E tests expect a mocked chat to execute a trade, but nothing says which input triggers what. *Suggest:* define a small table, e.g. a message containing "buy" buys 1 AAPL, "add" adds PYPL, "fail" returns `llm_error`, and anything else returns text only.

#### B. Clarifications

##### Trading and portfolio

1. **Average cost:** state that buys use the weighted average, and that sells leave `avg_cost` unchanged.
2. **Rounding:** `REAL` values can leave tiny remainders that stop a position from closing. *Suggest:* round quantities to 4 decimals and cash to 2 after each trade, and treat a zero quantity as closed.
3. **Atomicity:** cash, position and trade log updates should share one transaction, with trades run one at a time so that manual and AI trades cannot spend the same cash.
4. **Realized P&L:** only unrealized P&L is specified. Is leaving out realized P&L intentional?
5. **Trade error codes:** which code applies when trading a valid ticker that is not tracked: `unknown_ticker` or `price_unavailable`?

##### Market data and charts

1. **Mixed chart resolution:** history has 5-second points but live prices arrive every ~500ms, so the newest part of the chart would be 10 times denser. *Suggest:* update the latest point in place and start a new one every 5 seconds, dropping points older than 30 minutes.
2. **Held but unwatched tickers:** they do not appear in the watchlist, so they cannot be selected for the main chart. *Suggest:* make rows in the positions table clickable too.
3. **Selected ticker:** which ticker is selected on first load, and what is shown if the selected ticker is no longer tracked?
4. **Connection dot:** map it to `EventSource.readyState`: open = green, connecting = yellow, closed = red. When closed, the browser does not retry, so the frontend must reconnect itself.
5. **Portfolio history size:** a snapshot every 30 seconds is 2,880 rows a day with no limit. What time range should `/api/portfolio/history` return?

##### Chat behavior

1. **Failed calls:** is the user's message stored when the LLM call returns `502`? *Suggest:* no, so that a retry does not duplicate it.
2. **History limit:** how many past messages go into the prompt? *Suggest:* the latest 20.
3. **Action result shapes:** show a full example of the `actions` object with a trade and a watchlist change, including the fill price and whether `error` uses the same `{code, message}` shape as the API.
4. **"Manage the watchlist proactively":** may the AI change the watchlist without being asked? For trades, the rule is that the user must ask or agree.

##### Setup and deployment

1. **Database initialization:** the text says "on startup", "on first request" and "lazily" in different places. The price and snapshot tasks need the database at startup, so *suggest* startup only.
2. **Missing `.env`:** `docker run --env-file .env` fails if the file does not exist. Start scripts should create it from `.env.example`, or stop with a clear message. The app should still run without `OPENROUTER_API_KEY`, with only chat returning an error.
3. **Validation errors:** FastAPI's default `422` body does not match the shared error shape, so a custom handler is needed.
4. **Node version:** Node 20 reached end of life in April 2026. *Suggest:* use a current LTS version, and `npm ci` instead of `npm install` for reproducible builds.
5. **Network exposure:** `-p 8000:8000` accepts connections from other machines, and there is no login. *Suggest:* use `-p 127.0.0.1:8000:8000` locally. Any cloud deployment needs access control, or strangers can use up the OpenRouter credit.
6. **App Runner:** it has no persistent volumes, so the SQLite data would be lost on redeploy. Either accept this or choose another stretch target.
7. **Local development:** describe how to run the frontend and backend without Docker, including how `/api/*` reaches FastAPI from the Next.js dev server.
8. **`ARCHITECTURE.md`:** section 4 calls it the contract for all agents, but it does not exist yet. Will it be written, or should this document be the contract?

#### C. Opportunities to simplify

Listed roughly by how much work each one saves.

| Simplification | What it saves | Trade-off |
| :--- | :--- | :--- |
| **Deploy locally only.** Drop the App Runner stretch goal | Terraform, access control and storage questions | No hosted demo |
| **Use one way to run the app.** Keep the scripts and drop the optional root `docker-compose.yml`, or the reverse | Keeping two sets of run settings in sync | Slightly less choice |
| **Make this document the contract.** Add the response shapes here and drop `ARCHITECTURE.md` | A second document that can drift from this one | This document gets longer |
| **Drop UUID keys where a natural key exists.** Use `(user_id, ticker)` as the primary key for `watchlist` and `positions` | An unused column, and it prevents duplicate positions, which the current `positions` schema allows | None significant |

If the UUID keys stay, `positions` still needs a `UNIQUE` constraint on `(user_id, ticker)`, as `watchlist` already has.

**Recommended first step:** settle A1–A6.
