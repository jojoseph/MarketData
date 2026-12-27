import { expect, test } from '@playwright/test';
import { DEFAULT_TICKERS } from './support/api.ts';
import { App } from './support/app.ts';

// Runs first, on the untouched database, so it does not use the fixtures that reset the state.
test('first launch shows the default watchlist, $10,000 and streaming prices', async ({ page, request }) => {
  const app = new App(page);
  await app.open();

  await expect(app.cash).toHaveText('$10,000.00');
  await expect(app.totalValue).toHaveText('$10,000.00');

  await expect(app.rows).toHaveCount(DEFAULT_TICKERS.length);
  for (const [i, ticker] of DEFAULT_TICKERS.entries()) {
    await expect(app.rows.nth(i)).toHaveAttribute('data-testid', `watchlist-row-${ticker}`);
    await expect(app.price(ticker)).toHaveText(/^\$?\d[\d,]*\.\d\d$/);
  }
  await app.expectToKeepChanging(app.price('AAPL'));

  await expect(app.chart).toHaveAttribute('data-ticker', 'AAPL');
  await expect(app.chatInput).toBeVisible();
  await expect(app.page.getByTestId(/^position-row-/)).toHaveCount(0);

  const portfolio = await (await request.get('/api/portfolio')).json();
  expect(portfolio).toEqual({
    cash_balance: 10000,
    positions_value: 0,
    total_value: 10000,
    unrealized_pnl: 0,
    unrealized_pnl_percent: 0,
    positions: [],
  });
  expect(await (await request.get('/api/chat')).json()).toEqual({ messages: [] });
});
