import { test as base, expect } from '@playwright/test';
import { Api } from './api.ts';
import { App } from './app.ts';

export { expect };

interface Fixtures {
  /** Matches console errors that a test provokes on purpose, e.g. the browser's log of a 4xx response. */
  allowedConsoleErrors: RegExp | null;
  api: Api;
  app: App;
}

/** Every test starts without positions and with the default watchlist, and fails on console errors. */
export const test = base.extend<Fixtures>({
  allowedConsoleErrors: [null, { option: true }],

  api: async ({ request }, use) => {
    const api = new Api(request);
    await api.reset();
    await use(api);
  },

  // Depends on `api` so that the state is reset before the page loads.
  app: async ({ page, api: _api, allowedConsoleErrors }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`Uncaught ${error.stack ?? error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`${message.text()} (${message.location().url})`);
    });
    await use(new App(page));
    const unexpected = errors.filter((text) => !allowedConsoleErrors?.test(text));
    expect(unexpected, 'browser console errors').toEqual([]);
  },
});
