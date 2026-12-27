import { expect, test } from './support/fixtures.ts';

const failures = [
  ['GET', '/api/nope', undefined, 404, 'not_found'],
  ['GET', '/api/prices/history?ticker=ZZZZ', undefined, 404, 'not_found'],
  ['DELETE', '/api/watchlist/ZZZZ', undefined, 404, 'not_found'],
  ['POST', '/api/watchlist', { ticker: 'AAPL' }, 409, 'already_exists'],
  ['POST', '/api/watchlist', { ticker: '1' }, 422, 'invalid_request'],
  ['POST', '/api/watchlist', {}, 422, 'invalid_request'],
  ['POST', '/api/portfolio/trade', { ticker: 'AAPL', quantity: 1, side: 'BUY!' }, 422, 'invalid_request'],
  ['POST', '/api/portfolio/trade', { ticker: 'AAPL', quantity: 0, side: 'buy' }, 422, 'invalid_request'],
  ['POST', '/api/portfolio/trade', { ticker: 'AAPL', quantity: 0.00001, side: 'buy' }, 422, 'invalid_request'],
  ['POST', '/api/chat', { message: '   ' }, 422, 'invalid_request'],
  ['POST', '/api/chat', { message: 'x'.repeat(4001) }, 422, 'invalid_request'],
] as const;

for (const [method, path, data, status, code] of failures) {
  const body = data ? JSON.stringify(data).slice(0, 60) : '';
  test(`${method} ${path} ${body} answers ${status} ${code}`, async ({ api }) => {
    const response = await api.request.fetch(path, { method, data });
    expect(response.status()).toBe(status);
    expect(await response.json()).toEqual({ error: { code, message: expect.stringMatching(/\S/) } });
  });
}

test('the health check answers', async ({ request }) => {
  expect(await (await request.get('/api/health')).json()).toEqual({ status: 'ok' });
});
