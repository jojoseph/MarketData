import { expect, type Locator, type Page } from '@playwright/test';

export const parseMoney = (text: string) => {
  const value = Number(text.replace(/[^0-9.-]/g, ''));
  if (!/\d/.test(text) || Number.isNaN(value)) throw new Error(`Not a money value: "${text}"`);
  return value;
};

export const formatMoney = (value: number) =>
  value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

/** The UI, addressed through the test IDs in planning/ARCHITECTURE.md, section 7. */
export class App {
  readonly page: Page;
  readonly status: Locator;
  readonly totalValue: Locator;
  readonly cash: Locator;
  readonly rows: Locator;
  readonly chart: Locator;
  readonly tradeError: Locator;
  readonly watchlistError: Locator;
  readonly chatInput: Locator;

  constructor(page: Page) {
    this.page = page;
    this.status = page.getByTestId('connection-status');
    this.totalValue = page.getByTestId('total-value');
    this.cash = page.getByTestId('cash-balance');
    this.rows = page.getByTestId(/^watchlist-row-/);
    this.chart = page.getByTestId('main-chart');
    this.tradeError = page.getByTestId('trade-error');
    this.watchlistError = page.getByTestId('watchlist-error');
    this.chatInput = page.getByTestId('chat-input');
  }

  row = (ticker: string) => this.page.getByTestId(`watchlist-row-${ticker}`);
  price = (ticker: string) => this.page.getByTestId(`watchlist-price-${ticker}`);
  positionRow = (ticker: string) => this.page.getByTestId(`position-row-${ticker}`);
  positionQuantity = (ticker: string) => this.page.getByTestId(`position-quantity-${ticker}`);
  tile = (ticker: string) => this.page.getByTestId(`heatmap-tile-${ticker}`);

  async open(url = '/') {
    await this.page.goto(url);
    await this.ready();
  }

  async ready() {
    await expect(this.status).toHaveAttribute('data-status', 'connected');
    await expect(this.rows.first()).toBeVisible();
    await expect(this.cash).toHaveText(/^\$[\d,]+\.\d\d$/);
  }

  async addTicker(ticker: string) {
    await this.page.getByTestId('watchlist-add-input').fill(ticker);
    await this.page.getByTestId('watchlist-add-button').click();
  }

  async removeTicker(ticker: string) {
    await this.row(ticker).hover();
    await this.page.getByTestId(`watchlist-remove-${ticker}`).click();
  }

  /** Fills the trade bar, submits it and returns the server's answer. */
  async trade(side: 'buy' | 'sell', ticker: string, quantity: string) {
    await this.page.getByTestId('trade-ticker').fill(ticker);
    await this.page.getByTestId('trade-quantity').fill(quantity);
    const answered = this.page.waitForResponse('**/api/portfolio/trade');
    await this.page.getByTestId(`trade-${side}`).click();
    const response = await answered;
    return { status: response.status(), body: await response.json() };
  }

  async say(message: string) {
    await this.chatInput.fill(message);
    await this.page.getByTestId('chat-send').click();
  }

  /** Sends a message and waits for the reply. Returns the newest assistant message. */
  async ask(message: string) {
    const answered = this.page.waitForResponse(
      (r) => r.url().endsWith('/api/chat') && r.request().method() === 'POST',
    );
    await this.say(message);
    const response = await answered;
    const body = await response.json();
    if (response.ok()) {
      const reply = this.page.getByTestId('chat-message-assistant').last();
      await expect(this.page.getByTestId('chat-message-user').last()).toContainText(message);
      await expect(reply).toContainText(body.message);
    }
    await expect(this.page.getByTestId('chat-loading')).toBeHidden();
    return { status: response.status(), body };
  }

  /** The most recent action shown in the chat. */
  lastAction = () => this.page.getByTestId('chat-action').last();

  /** Waits until the text of an element has changed `times` times. */
  async expectToKeepChanging(locator: Locator, times = 2) {
    for (let i = 0; i < times; i++) {
      const before = await locator.innerText();
      await expect(locator).not.toHaveText(before, { useInnerText: true });
    }
  }
}
