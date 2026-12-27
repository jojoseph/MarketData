import type { Locator } from '@playwright/test';
import type { Api, Portfolio } from './support/api.ts';
import { expect, test } from './support/fixtures.ts';

const fillColor = (tile: Locator) =>
  tile.evaluate((element) => {
    // The tile may be an HTML box or an SVG group. Read the first visible color.
    for (const node of [element, ...element.querySelectorAll('*')]) {
      const style = getComputedStyle(node);
      const color = node instanceof SVGGeometryElement ? style.fill : style.backgroundColor;
      const canvas = new OffscreenCanvas(1, 1).getContext('2d')!;
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      const [red, green, blue, alpha] = canvas.getImageData(0, 0, 1, 1).data;
      if (alpha > 0) return { red, green, blue };
    }
    throw new Error('The tile has no fill');
  });

const area = async (tile: Locator) => {
  const box = (await tile.boundingBox())!;
  return box.width * box.height;
};

test('the heatmap colors tiles by P&L and sizes them by weight', async ({ app, api }) => {
  await api.trade('AAPL', 'buy', 20);
  await api.trade('JPM', 'buy', 5);
  // Real prices barely move during a test, so change the reported cost to force a gain and a loss.
  await app.page.route('**/api/portfolio', async (route) => {
    const response = await route.fetch();
    const portfolio: Portfolio = await response.json();
    for (const position of portfolio.positions) {
      const cost = position.current_price * (position.ticker === 'AAPL' ? 0.8 : 1.25);
      position.avg_cost = Math.round(cost * 100) / 100;
      position.unrealized_pnl = (position.current_price - position.avg_cost) * position.quantity;
      position.unrealized_pnl_percent = (position.current_price / position.avg_cost - 1) * 100;
    }
    await route.fulfill({ response, json: portfolio });
  });
  await app.open();

  await expect(app.tile('AAPL')).toHaveAttribute('data-pnl', 'positive');
  await expect(app.tile('JPM')).toHaveAttribute('data-pnl', 'negative');
  const gain = await fillColor(app.tile('AAPL'));
  expect(gain.green, JSON.stringify(gain)).toBeGreaterThan(gain.red);
  const loss = await fillColor(app.tile('JPM'));
  expect(loss.red, JSON.stringify(loss)).toBeGreaterThan(loss.green);

  const { positions } = await api.portfolio();
  const weight = (ticker: string) => positions.find((p) => p.ticker === ticker)!.weight;
  const expected = weight('AAPL') / weight('JPM');
  const actual = (await area(app.tile('AAPL'))) / (await area(app.tile('JPM')));
  expect(actual / expected).toBeGreaterThan(0.8);
  expect(actual / expected).toBeLessThan(1.25);
});

/** The chart needs unique times, so it draws one point for each second that has a snapshot. */
const recordedSeconds = async (api: Api) => {
  const seconds = (await api.snapshots()).map((s) => Math.floor(Date.parse(s.recorded_at) / 1000));
  return [...new Set(seconds)];
};

test('the portfolio value chart shows the recorded snapshots', async ({ app, api }) => {
  const before = (await api.snapshots()).length;
  await api.trade('AAPL', 'buy', 1);
  expect((await api.snapshots()).length, 'a trade records a snapshot').toBeGreaterThan(before);
  const recorded = (await recordedSeconds(api)).length;
  await app.open();
  const chart = app.page.getByTestId('pnl-chart');
  await expect(chart.locator('canvas').first()).toBeVisible();
  await expect
    .poll(async () => Number(await chart.getAttribute('data-points')))
    .toBeGreaterThanOrEqual(recorded);
});

test('a trade adds a point to the portfolio value chart without a reload', async ({ app, api }) => {
  await app.open();
  const chart = app.page.getByTestId('pnl-chart');
  const points = async () => Number(await chart.getAttribute('data-points'));
  const recorded = await recordedSeconds(api);
  await expect.poll(points).toBeGreaterThanOrEqual(recorded.length);
  const before = await points();
  // A snapshot in the same second as the previous one would replace its point.
  await expect.poll(() => Math.floor(Date.now() / 1000)).toBeGreaterThan(recorded.at(-1)!);
  await app.trade('buy', 'AAPL', '1');
  await expect.poll(points).toBeGreaterThan(before);
});

test('all position columns are visible on a 1280 px wide screen', async ({ app, api }) => {
  await api.trade('AAPL', 'buy', 10);
  await app.page.setViewportSize({ width: 1280, height: 720 });
  await app.open();
  await expect(app.chatInput).toBeVisible();
  await expect(app.positionRow('AAPL')).toBeVisible();
  for (const header of await app.page.getByTestId('positions-table').getByRole('columnheader').all()) {
    await expect(header).toBeInViewport({ ratio: 1 });
  }
});
