# Market Data

An AI-powered trading workstation: live-streaming prices, a simulated $10,000 portfolio, and an LLM assistant that can analyze positions and execute trades. Built entirely by coding agents as the capstone for an agentic AI coding course.

> **Status:** planning. The application code has not been written yet; the features and commands below describe the intended first version.

## Features

- Live price watchlist with sparklines and a detailed chart per ticker
- Market-order buying and selling with virtual cash
- Portfolio heatmap, positions table and value-over-time chart
- AI chat that trades and manages the watchlist through natural language

## Architecture

A single Docker container serving everything on port 8000:

| Part | Technology |
| :--- | :--- |
| Frontend | Next.js + TypeScript (static export), Tailwind CSS |
| Backend | FastAPI, Python managed with `uv` |
| Database | SQLite |
| Live prices | Server-Sent Events from a built-in market simulator |
| AI | LiteLLM → OpenRouter (Cerebras inference) |

## Getting started

1. Copy `.env.example` to `.env` and set the values:

   | Variable | Purpose |
   | :--- | :--- |
   | `OPENROUTER_API_KEY` | Required for AI chat |
   | `LLM_MOCK` | `true` returns mock AI responses, for testing |
   | `MASSIVE_API_KEY` | Real market data; not used in the first version |

2. Once the application is built, run it with Docker:

   ```bash
   docker build -t finally .
   docker run -v finally-data:/app/db -p 8000:8000 --env-file .env finally
   ```

3. Open <http://localhost:8000>.

## Project layout

```text
frontend/   Next.js app
backend/    FastAPI app
planning/   Project documentation
test/       Playwright end-to-end tests
db/         SQLite runtime location
```

See [planning/PLAN.md](planning/PLAN.md) for the full specification.
