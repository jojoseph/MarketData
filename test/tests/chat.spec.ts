import { randomUUID } from 'node:crypto';
import { formatMoney } from './support/app.ts';
import { expect, test } from './support/fixtures.ts';

// The replies come from the mock; see planning/ARCHITECTURE.md, section 6, for the trigger words.
// Chat history cannot be reset, so messages carry a unique marker without any trigger word.
const marker = () => `ref ${randomUUID()}`;

test('answers a plain message without actions', async ({ app }) => {
  await app.open();
  const { status, body } = await app.ask(`hello ${marker()}`);
  expect(status).toBe(200);
  expect(body.actions).toEqual({ trades: [], watchlist_changes: [] });
  const reply = app.page.getByTestId('chat-message-assistant').last();
  await expect(reply.getByTestId('chat-action')).toHaveCount(0);
  await expect(app.chatInput).toHaveValue('');
});

test('shows a loading indicator until the reply arrives', async ({ app }) => {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await app.page.route('**/api/chat', async (route) => {
    if (route.request().method() === 'POST') await released;
    await route.continue();
  });
  await app.open();
  const loading = app.page.getByTestId('chat-loading');
  await expect(loading).toBeHidden();
  const text = `hello ${marker()}`;
  await app.say(text);
  await expect(loading).toBeVisible();
  await expect(app.page.getByTestId('chat-message-user').last()).toContainText(text);
  release();
  await expect(loading).toBeHidden();
});

test('buys through the chat and shows the trade inline', async ({ app, api }) => {
  await app.open();
  const { body } = await app.ask(`please buy ${marker()}`);
  expect(body.actions.trades).toEqual([
    { ticker: 'AAPL', side: 'buy', quantity: 1, status: 'executed', price: expect.any(Number) },
  ]);
  await expect(app.lastAction()).toHaveAttribute('data-status', 'executed');
  await expect(app.lastAction()).toContainText('AAPL');
  await expect(app.positionQuantity('AAPL')).toHaveText(/^1(\.0+)?$/);
  await expect(app.cash).toHaveText(formatMoney((await api.portfolio()).cash_balance));
});

test('sells through the chat', async ({ app, api }) => {
  await api.trade('AAPL', 'buy', 1);
  await app.open();
  await expect(app.positionRow('AAPL')).toBeVisible();
  await app.ask(`please sell ${marker()}`);
  await expect(app.lastAction()).toHaveAttribute('data-status', 'executed');
  await expect(app.positionRow('AAPL')).toHaveCount(0);
});

test('adds and removes a watchlist ticker through the chat', async ({ app }) => {
  await app.open();
  await app.ask(`please add ${marker()}`);
  await expect(app.lastAction()).toHaveAttribute('data-status', 'executed');
  await expect(app.lastAction()).toContainText('PYPL');
  await expect(app.row('PYPL')).toBeVisible();

  await app.ask(`please remove ${marker()}`);
  await expect(app.row('PYPL')).toHaveCount(0);
  await expect(app.lastAction()).toHaveAttribute('data-status', 'executed');
});

test('shows a failed trade inline', async ({ app, api }) => {
  const before = await api.portfolio();
  await app.open();
  const { status, body } = await app.ask(`overspend ${marker()}`);
  expect(status).toBe(200);
  const [trade] = body.actions.trades;
  expect(trade).toMatchObject({ status: 'failed', error: { code: 'insufficient_cash' } });
  await expect(app.lastAction()).toHaveAttribute('data-status', 'failed');
  await expect(app.lastAction()).toContainText(trade.error.message);
  expect(await api.portfolio()).toEqual(before);
});

test('restores the conversation and its actions after a reload', async ({ app }) => {
  await app.open();
  const bought = `please buy ${marker()}`;
  const failed = `overspend ${marker()}`;
  await app.ask(bought);
  const { body } = await app.ask(failed);

  await app.page.reload();
  await expect(app.page.getByTestId('chat-message-user').filter({ hasText: bought })).toHaveCount(1);
  await expect(app.page.getByTestId('chat-message-user').last()).toContainText(failed);
  await expect(app.page.getByTestId('chat-message-assistant').last()).toContainText(body.message);
  const actions = app.page.getByTestId('chat-action');
  await expect(actions.nth(-2)).toHaveAttribute('data-status', 'executed');
  await expect(actions.last()).toHaveAttribute('data-status', 'failed');
  await expect(actions.last()).toContainText(body.actions.trades[0].error.message);
});

test('the panel collapses and expands', async ({ app }) => {
  await app.open();
  await expect(app.chatInput).toBeVisible();
  await app.page.getByTestId('chat-toggle').click();
  await expect(app.chatInput).toBeHidden();
  await app.page.getByTestId('chat-toggle').click();
  await expect(app.chatInput).toBeVisible();
});

test.describe('when the LLM fails', () => {
  test.use({ allowedConsoleErrors: /status of 502 .*\/api\/chat/ });

  test('shows the error, stores nothing and recovers', async ({ app, api }) => {
    await app.open();
    const failing = `fail ${marker()}`;
    const { status, body } = await app.ask(failing);
    expect(status).toBe(502);
    expect(body.error.code).toBe('llm_error');
    const error = app.page.getByTestId('chat-error');
    await expect(error).toBeVisible();
    await expect(error).toContainText(body.error.message);
    expect((await api.chat()).filter((m) => m.content.includes(failing))).toEqual([]);

    await app.ask(`hello ${marker()}`);
    await expect(error).toBeHidden();
  });
});
