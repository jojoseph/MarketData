import type { Locator } from '@playwright/test';
import { DEFAULT_TICKERS } from './support/api.ts';
import { expect, test } from './support/fixtures.ts';

/** Number of non-transparent pixels on the canvases inside an element. */
const drawnPixels = (chart: Locator) =>
  chart.evaluate((element) => {
    let drawn = 0;
    for (const canvas of element.querySelectorAll('canvas')) {
      if (!canvas.width || !canvas.height) continue;
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 3; i < data.length; i += 4) if (data[i] > 0) drawn++;
    }
    return drawn;
  });

test('every watchlist row has a sparkline', async ({ app }) => {
  await app.open();
  for (const ticker of DEFAULT_TICKERS) {
    await expect(app.row(ticker).locator('canvas, svg').first()).toBeVisible();
  }
});

test('30 minutes of history are available for each tracked ticker', async ({ api }) => {
  await api.watch('PYPL');
  const { history } = await (await api.request.get('/api/prices/history')).json();
  expect(Object.keys(history).sort()).toEqual([...DEFAULT_TICKERS, 'PYPL'].sort());
  for (const [ticker, points] of Object.entries<{ time: string; price: number }[]>(history)) {
    expect(points.length, ticker).toBeGreaterThanOrEqual(355);
    expect(points.length, ticker).toBeLessThanOrEqual(361);
    const times = points.map((p) => Date.parse(p.time));
    expect(times, ticker).toEqual([...times].sort((a, b) => a - b));
    expect(points.every((p) => p.price > 0), ticker).toBe(true);
  }
});

test('the main chart follows the ticker selected in the watchlist', async ({ app }) => {
  await app.open();
  await expect(app.chart).toHaveAttribute('data-ticker', 'AAPL');
  await expect.poll(() => drawnPixels(app.chart)).toBeGreaterThan(500);

  await app.row('MSFT').click();
  await expect(app.chart).toHaveAttribute('data-ticker', 'MSFT');
  await expect.poll(() => drawnPixels(app.chart)).toBeGreaterThan(500);
});

test('the main chart follows the ticker selected in the positions table', async ({ app, api }) => {
  await api.trade('JPM', 'buy', 1);
  await app.open();
  await app.positionRow('JPM').click();
  await expect(app.chart).toHaveAttribute('data-ticker', 'JPM');
});

test('selects the first ticker when the selected one is no longer tracked', async ({ app, api }) => {
  await api.watch('PYPL');
  await app.open();
  await app.row('PYPL').click();
  await expect(app.chart).toHaveAttribute('data-ticker', 'PYPL');
  await app.removeTicker('PYPL');
  await expect(app.chart).toHaveAttribute('data-ticker', 'AAPL');
});
