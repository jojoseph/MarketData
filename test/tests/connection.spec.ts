import { test as base, expect } from './support/fixtures.ts';
import { FlakyProxy } from './support/flaky-proxy.ts';

const test = base.extend<{ link: FlakyProxy }>({
  link: async ({ baseURL }, use) => {
    const proxy = await FlakyProxy.start(baseURL!);
    await use(proxy);
    await proxy.stop();
  },
});

// The browser logs every failed request while the connection is broken.
test.use({ allowedConsoleErrors: /Failed to load resource|ERR_\w+/ });

test('reconnects by itself after the connection drops', async ({ app, link }) => {
  await app.open(link.url);
  await app.expectToKeepChanging(app.price('AAPL'));
  const requests = link.streamRequests;

  link.set('down');
  await expect(app.status).not.toHaveAttribute('data-status', 'connected');
  const frozen = await app.price('AAPL').innerText();

  link.set('forward');
  await expect(app.status).toHaveAttribute('data-status', 'connected', { timeout: 20_000 });
  expect(link.streamRequests).toBeGreaterThan(requests);
  await expect(app.price('AAPL')).not.toHaveText(frozen);
  await app.expectToKeepChanging(app.price('AAPL'));
});

test('reconnects after the server answers with an error', async ({ app, link }) => {
  await app.open(link.url);

  // An HTTP error closes an EventSource for good, so the app has to open a new one.
  link.set('error');
  await expect(app.status).toHaveAttribute('data-status', 'disconnected', { timeout: 20_000 });

  link.set('forward');
  await expect(app.status).toHaveAttribute('data-status', 'connected', { timeout: 20_000 });
  await app.expectToKeepChanging(app.price('AAPL'));
});
