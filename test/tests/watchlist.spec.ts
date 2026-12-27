import { DEFAULT_TICKERS } from './support/api.ts';
import { expect, test } from './support/fixtures.ts';

test('adds a ticker, normalizing its case, and shows a live price', async ({ app, api }) => {
  await app.open();
  await app.addTicker(' pypl ');

  await expect(app.row('PYPL')).toBeVisible();
  await expect(app.price('PYPL')).toHaveText(/\d\.\d\d$/);
  await app.expectToKeepChanging(app.price('PYPL'));
  await expect(app.watchlistError).toBeHidden();
  expect(await api.watchlist()).toEqual([...DEFAULT_TICKERS, 'PYPL']);

  await app.page.reload();
  await expect(app.row('PYPL')).toBeVisible();
});

test('accepts a class suffix', async ({ app }) => {
  await app.open();
  await app.addTicker('BRK.B');
  await expect(app.row('BRK.B')).toBeVisible();
  await expect(app.price('BRK.B')).toHaveText(/\d\.\d\d$/);
});

test('removes a ticker', async ({ app, api }) => {
  await app.open();
  await app.removeTicker('NFLX');

  await expect(app.row('NFLX')).toHaveCount(0);
  await expect(app.rows).toHaveCount(DEFAULT_TICKERS.length - 1);
  expect(await api.watchlist()).not.toContain('NFLX');

  await app.page.reload();
  await app.ready();
  await expect(app.row('NFLX')).toHaveCount(0);
});

test('stays usable when every ticker is removed', async ({ app, api }) => {
  for (const ticker of DEFAULT_TICKERS) await api.unwatch(ticker);
  await app.page.goto('/');
  await expect(app.status).toHaveAttribute('data-status', 'connected');
  await expect(app.rows).toHaveCount(0);

  await app.addTicker('AAPL');
  await expect(app.row('AAPL')).toBeVisible();
  await expect(app.chart).toHaveAttribute('data-ticker', 'AAPL');
});

test('flashes a price when it changes', async ({ app }) => {
  await app.open();
  // Watches every frame until the background behind the price has changed and then faded back.
  await app.price('AAPL').evaluate((element, rowId) => {
    const background = () => {
      const colors: string[] = [];
      for (let node: Element | null = element; node; node = node.parentElement) {
        colors.push(getComputedStyle(node).backgroundColor);
        if (node.getAttribute('data-testid') === rowId) break;
      }
      return colors.join();
    };
    return new Promise<void>((resolve, reject) => {
      const started = performance.now();
      const seen: string[] = [];
      const check = () => {
        const now = background();
        if (seen.at(-1) !== now) seen.push(now);
        if (seen.length > 2 && seen.indexOf(now) < seen.length - 1) return resolve();
        if (performance.now() - started > 15_000) return reject(new Error(`No flash, saw: ${seen.join(' | ')}`));
        requestAnimationFrame(check);
      };
      check();
    });
  }, 'watchlist-row-AAPL');
});

test.describe('rejected tickers', () => {
  test.use({ allowedConsoleErrors: /status of 4(09|22) .*\/api\/watchlist/ });

  test('shows an error for a duplicate', async ({ app, api }) => {
    await app.open();
    await app.addTicker('aapl');
    await expect(app.watchlistError).toBeVisible();
    await expect(app.watchlistError).toContainText(/AAPL|already/i);
    await expect(app.rows).toHaveCount(DEFAULT_TICKERS.length);
    expect(await api.watchlist()).toEqual(DEFAULT_TICKERS);
  });

  for (const invalid of ['123', 'TOOLONG', 'A-B']) {
    test(`shows an error for the malformed ticker ${invalid}`, async ({ app, api }) => {
      await app.open();
      await app.addTicker(invalid);
      await expect(app.watchlistError).toBeVisible();
      await expect(app.watchlistError).toHaveText(/\w+/);
      await expect(app.rows).toHaveCount(DEFAULT_TICKERS.length);
      expect(await api.watchlist()).toEqual(DEFAULT_TICKERS);
    });
  }

  test('clears the error after a valid ticker is added', async ({ app }) => {
    await app.open();
    await app.addTicker('AAPL');
    await expect(app.watchlistError).toBeVisible();
    await app.addTicker('PYPL');
    await expect(app.row('PYPL')).toBeVisible();
    await expect(app.watchlistError).toBeHidden();
  });
});
