import { formatMoney, parseMoney } from './support/app.ts';
import { expect, test } from './support/fixtures.ts';

/** Equal once rounded to cents. An exact half cent may round either way. */
const expectCents = (actual: number, exact: number) =>
  expect(Math.abs(actual - exact), `${actual} is ${exact} in cents`).toBeLessThanOrEqual(0.005 + 1e-6);

test('buying reduces cash and opens a position', async ({ app, api }) => {
  await app.open();
  const before = (await api.portfolio()).cash_balance;
  const { status, body } = await app.trade('buy', 'aapl', '10');

  expect(status).toBe(200);
  expect(body.trade).toMatchObject({ ticker: 'AAPL', side: 'buy', quantity: 10 });
  expectCents(body.cash_balance, before - 10 * body.trade.price);
  await expect(app.cash).toHaveText(formatMoney(body.cash_balance));
  await expect(app.positionQuantity('AAPL')).toHaveText(/^10(\.0+)?$/);
  await expect(app.tradeError).toBeHidden();
  expect(await api.position('AAPL')).toMatchObject({ quantity: 10, avg_cost: body.trade.price });

  await app.page.reload();
  await expect(app.positionQuantity('AAPL')).toHaveText(/^10(\.0+)?$/);
  await expect(app.cash).toHaveText(formatMoney(body.cash_balance));
});

test('buying more averages the cost', async ({ app, api }) => {
  await app.open();
  const first = await app.trade('buy', 'TSLA', '1');
  const second = await app.trade('buy', 'TSLA', '3');
  await expect(app.positionQuantity('TSLA')).toHaveText(/^4(\.0+)?$/);
  const average = (first.body.trade.price + 3 * second.body.trade.price) / 4;
  expectCents((await api.position('TSLA'))!.avg_cost, average);
});

test('selling part of a position keeps the rest', async ({ app, api }) => {
  await api.trade('MSFT', 'buy', 5);
  const { avg_cost } = (await api.position('MSFT'))!;
  const before = (await api.portfolio()).cash_balance;
  await app.open();

  const { status, body } = await app.trade('sell', 'MSFT', '1.5');
  expect(status).toBe(200);
  expectCents(body.cash_balance, before + 1.5 * body.trade.price);
  await expect(app.cash).toHaveText(formatMoney(body.cash_balance));
  await expect(app.positionQuantity('MSFT')).toHaveText(/^3\.50*$/);
  expect(await api.position('MSFT')).toMatchObject({ quantity: 3.5, avg_cost });
});

test('selling everything removes the position', async ({ app, api }) => {
  await api.trade('V', 'buy', 0.3333);
  await app.open();
  await expect(app.positionRow('V')).toBeVisible();
  await expect(app.tile('V')).toBeVisible();

  await app.trade('sell', 'V', '0.3333');
  await expect(app.positionRow('V')).toHaveCount(0);
  await expect(app.tile('V')).toHaveCount(0);
  expect(await api.position('V')).toBeUndefined();
  await expect(app.totalValue).toHaveText(await app.cash.innerText());
});

test('a held ticker is still priced after it leaves the watchlist', async ({ app, api }) => {
  await api.watch('PYPL');
  await api.trade('PYPL', 'buy', 2);
  await app.open();
  await app.removeTicker('PYPL');

  await expect(app.row('PYPL')).toHaveCount(0);
  await expect(app.positionRow('PYPL')).toBeVisible();
  await app.expectToKeepChanging(app.positionRow('PYPL'));

  await app.page.reload();
  await app.ready();
  await expect(app.row('PYPL')).toHaveCount(0);
  await app.expectToKeepChanging(app.positionRow('PYPL'));

  // It can still be charted and sold, after which it is no longer tracked.
  await app.positionRow('PYPL').click();
  await expect(app.chart).toHaveAttribute('data-ticker', 'PYPL');
  expect((await app.trade('sell', 'PYPL', '2')).status).toBe(200);
  await expect(app.positionRow('PYPL')).toHaveCount(0);
  await expect(app.chart).toHaveAttribute('data-ticker', 'AAPL');
  expect((await api.request.get('/api/prices/history?ticker=PYPL')).status()).toBe(404);
});

test('the header total follows live prices', async ({ app, api }) => {
  await api.trade('NVDA', 'buy', 10);
  await api.trade('JPM', 'buy', 5);
  await app.open();
  await app.expectToKeepChanging(app.totalValue);
  // Prices move between the two readings, so wait for a moment at which both agree.
  await expect
    .poll(async () => {
      const shown = parseMoney(await app.totalValue.innerText());
      return Math.abs(shown - (await api.portfolio()).total_value);
    })
    .toBeLessThan(0.5);
});

test.describe('failed trades', () => {
  test.use({ allowedConsoleErrors: /status of 4(00|22) .*\/api\/portfolio\/trade/ });

  const cases = [
    { name: 'too little cash', side: 'buy', ticker: 'AAPL', quantity: '1000000', code: 'insufficient_cash' },
    { name: 'too few shares', side: 'sell', ticker: 'AAPL', quantity: '1', code: 'insufficient_shares' },
    { name: 'an untracked ticker', side: 'buy', ticker: 'ZZZZ', quantity: '1', code: 'price_unavailable' },
  ] as const;

  for (const { name, side, ticker, quantity, code } of cases) {
    test(`${name} shows the error and changes nothing`, async ({ app, api }) => {
      const before = await api.portfolio();
      await app.open();
      const { status, body } = await app.trade(side, ticker, quantity);
      expect(status).toBe(400);
      expect(body.error.code).toBe(code);
      await expect(app.tradeError).toBeVisible();
      await expect(app.tradeError).toContainText(body.error.message);
      await expect(app.cash).toHaveText(formatMoney(before.cash_balance));
      expect(await api.portfolio()).toEqual(before);
    });
  }

  for (const quantity of ['0', '-1', '1.23456']) {
    test(`quantity ${quantity} is not traded`, async ({ app, api }) => {
      const before = await api.portfolio();
      await app.open();
      await app.page.getByTestId('trade-ticker').fill('AAPL');
      await app.page.getByTestId('trade-quantity').fill(quantity);
      const buy = app.page.getByTestId('trade-buy');
      // The UI may either block the button or show an error.
      if (await buy.isEnabled()) {
        await buy.click();
        await expect(app.tradeError).toBeVisible();
      }
      expect(await api.portfolio()).toEqual(before);
    });
  }

  test('the error clears after a successful trade', async ({ app }) => {
    await app.open();
    await app.trade('sell', 'AAPL', '1');
    await expect(app.tradeError).toBeVisible();
    await app.trade('buy', 'AAPL', '1');
    await expect(app.positionRow('AAPL')).toBeVisible();
    await expect(app.tradeError).toBeHidden();
  });
});
