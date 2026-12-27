# End-to-end tests

Playwright tests that drive the real app in Chromium. The LLM is always mocked, and the database is always a new, temporary one; `db/finally.db` is never touched.

## Run without Docker

Needs Node and uv. Build the frontend first, and again after each frontend change:

```bash
cd frontend && npm ci && npm run build
cd ../test && npm ci && npx playwright install --only-shell chromium
npm test
```

If the browser download fails with a certificate error behind a company proxy, set `NODE_OPTIONS=--use-system-ca` for that command.

Playwright starts the FastAPI server on port 8014 (or `E2E_PORT`) with its database in `test/.tmp/`, and stops it afterwards. The port must be free.

```bash
npm test -- --no-deps --project=app -g "heatmap"   # tests matching a name
npm run report                                       # open the last HTML report
npm run typecheck
```

To finish sooner, run shards at the same time, each on its own port. Every shard has its own server, database and results folder, and runs `fresh-start` first:

```bash
E2E_PORT=8014 npx playwright test --shard=1/2 &
E2E_PORT=8017 npx playwright test --shard=2/2 &
wait
```

## Run with Docker

From the project root:

```bash
docker compose -f test/docker-compose.test.yml up --build --exit-code-from playwright
docker compose -f test/docker-compose.test.yml down -v
```

The Playwright image version in `docker-compose.test.yml` must equal the `@playwright/test` version in `package.json`. Update both together.

To test an app that is already running, set `E2E_BASE_URL`. It needs `LLM_MOCK=true` and an unused database, because the tests trade and edit the watchlist.

## How the tests work

- The app has a single user, so tests run one at a time. Before each test the fixtures in `tests/support/fixtures.ts` sell all positions and restore the default watchlist through the API. Specs do not depend on each other's order
- `fresh-start.spec.ts` is the exception: it checks the untouched database, so it is a separate project that always runs first. If it fails, the other tests are skipped
- A test fails on any browser console error that it does not list in `allowedConsoleErrors`
- Elements are found through the test IDs in `planning/ARCHITECTURE.md`, section 7
- Prices move constantly, so tests compare the UI with the API or wait for a change; they do not expect fixed prices and do not sleep
- `connection.spec.ts` runs the browser through a small proxy that cuts the price stream
