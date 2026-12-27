import { defineConfig, devices } from '@playwright/test';

// Set in Docker, where the app is already running. Otherwise Playwright starts it.
const externalUrl = process.env.E2E_BASE_URL;
// Each port has its own server, database and results, so shards can run at the same time.
const port = process.env.E2E_PORT ?? '8014';
const localUrl = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests',
  outputDir: `test-results/${port}`,
  // The app has one user and one database, so tests must run one at a time.
  workers: 1,
  // With one worker this only lets --shard split files.
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: `playwright-report/${port}` }]],
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1600, height: 1000 },
    baseURL: externalUrl ?? localUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    // Needs the untouched database, so it always runs before everything else.
    { name: 'fresh-start', testMatch: 'fresh-start.spec.ts' },
    { name: 'app', testIgnore: 'fresh-start.spec.ts', dependencies: ['fresh-start'] },
  ],
  webServer: externalUrl
    ? undefined
    : {
        command: 'node start-server.mjs',
        url: `${localUrl}/api/health`,
        reuseExistingServer: false,
        timeout: 120_000,
      },
});
