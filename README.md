# Market Data

An AI-powered trading workstation: live-streaming prices, a simulated $10,000 portfolio, and an LLM assistant that can analyze positions and execute trades. Built entirely by coding agents as the capstone for an agentic AI coding course.

## Features

- Live price watchlist with sparklines and a detailed chart per ticker
- Market-order buying and selling with virtual cash
- Portfolio heatmap, positions table and value-over-time chart
- AI chat that trades and manages the watchlist through natural language

Prices come from a built-in simulator, so no market data account is needed.

## Quick start

You need [Docker](https://docs.docker.com/get-docker/) running.

| | macOS / Linux | Windows (PowerShell) |
| :--- | :--- | :--- |
| Start | `./scripts/start_mac.sh` | `.\scripts\start_windows.ps1` |
| Rebuild after code changes | `./scripts/start_mac.sh --build` | `.\scripts\start_windows.ps1 -Build` |
| Stop | `./scripts/stop_mac.sh` | `.\scripts\stop_windows.ps1` |

Then open <http://localhost:8000>. Add `--open` (`-Open` on Windows) to open the browser automatically. If Windows blocks the scripts, run them with `powershell -ExecutionPolicy Bypass -File .\scripts\start_windows.ps1`.

The first start builds the image, which takes a few minutes. Your portfolio is kept in the Docker volume `finally-data` when the app stops. To start over, stop the app and run `docker volume rm finally-data`.

`docker compose up --build -d` works too. Use either Compose or the scripts, not both at once.

## Configuration

The start scripts create `.env` from `.env.example` if it is missing. Stop and start the app after changing it.

| Variable | Purpose |
| :--- | :--- |
| `OPENROUTER_API_KEY` | Required for AI chat; everything else works without it |
| `LLM_MOCK` | `true` returns fixed AI responses without calling an LLM, for testing |
| `MASSIVE_API_KEY` | Reserved for real market data in a later phase; currently ignored |

To use a port other than 8000, set the `FINALLY_PORT` environment variable before starting.

### Company networks that inspect HTTPS

If the image build or AI chat fails with a certificate error, your network probably re-signs HTTPS traffic with its own root certificate, which containers do not trust. Create a PEM file with the usual public root certificates plus your company's root, and set `FINALLY_CA_BUNDLE` to its path before starting:

```bash
FINALLY_CA_BUNDLE=~/ca-bundle.pem ./scripts/start_mac.sh
```

```powershell
$env:FINALLY_CA_BUNDLE = "$HOME\ca-bundle.pem"; .\scripts\start_windows.ps1
```

The scripts use the file while building and mount it read-only while running; it is never stored in the image. Compose does not support this setting. Without Docker, set `SSL_CERT_FILE` to the file instead.

## Running without Docker

You need [uv](https://docs.astral.sh/uv/) and Node 26.

```bash
cd frontend
npm ci
npm run build
cd ../backend
uv run uvicorn app.main:app --port 8000
```

This serves the whole app on <http://localhost:8000> and stores its data in `db/finally.db`. For frontend development, keep the backend running and use `npm run dev` in `frontend/`, which serves on port 3000 and forwards API calls to port 8000.

## Tests

In `backend/`:

```bash
uv run pytest
```

In `frontend/` (after `npm ci`):

```bash
npm test
```

The end-to-end tests use Playwright; see [test/README.md](test/README.md).

## Architecture

One container serves everything on one port:

| Part | Technology |
| :--- | :--- |
| Frontend | Next.js + TypeScript (static export), Tailwind CSS |
| Backend | FastAPI, Python managed with `uv` |
| Database | SQLite |
| Live prices | Server-Sent Events from the built-in simulator |
| AI | LiteLLM → OpenRouter (Cerebras inference) |

```text
frontend/   Next.js app
backend/    FastAPI app, including the database schema in backend/db/
scripts/    Start and stop scripts
test/       End-to-end tests
db/         Database location when running without Docker
planning/   Project documentation
```

See [planning/PLAN.md](planning/PLAN.md) for the specification and [planning/ARCHITECTURE.md](planning/ARCHITECTURE.md) for the API and component contract.
