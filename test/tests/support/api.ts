import { expect, type APIRequestContext } from '@playwright/test';

export const DEFAULT_TICKERS = ['AAPL', 'GOOGL', 'MSFT', 'AMZN', 'TSLA', 'NVDA', 'META', 'JPM', 'V', 'NFLX'];

export interface Position {
  ticker: string;
  quantity: number;
  avg_cost: number;
  current_price: number;
  market_value: number;
  unrealized_pnl: number;
  unrealized_pnl_percent: number;
  weight: number;
}

export interface Portfolio {
  cash_balance: number;
  positions_value: number;
  total_value: number;
  unrealized_pnl: number;
  unrealized_pnl_percent: number;
  positions: Position[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actions: { trades: unknown[]; watchlist_changes: unknown[] } | null;
}

/** Direct access to the backend, for setup and for checking the UI against the real state. */
export class Api {
  readonly request: APIRequestContext;

  constructor(request: APIRequestContext) {
    this.request = request;
  }

  private async get<T>(path: string): Promise<T> {
    const response = await this.request.get(path);
    expect(response.status(), `GET ${path}`).toBe(200);
    return response.json();
  }

  portfolio = () => this.get<Portfolio>('/api/portfolio');

  position = async (ticker: string) => (await this.portfolio()).positions.find((p) => p.ticker === ticker);

  watchlist = async () =>
    (await this.get<{ tickers: { ticker: string }[] }>('/api/watchlist')).tickers.map((t) => t.ticker);

  chat = async () => (await this.get<{ messages: ChatMessage[] }>('/api/chat')).messages;

  snapshots = async () =>
    (await this.get<{ snapshots: { total_value: number; recorded_at: string }[] }>('/api/portfolio/history')).snapshots;

  async trade(ticker: string, side: 'buy' | 'sell', quantity: number) {
    const response = await this.request.post('/api/portfolio/trade', { data: { ticker, side, quantity } });
    expect(response.ok(), `${side} ${quantity} ${ticker}: ${await response.text()}`).toBe(true);
  }

  async watch(ticker: string) {
    const response = await this.request.post('/api/watchlist', { data: { ticker } });
    expect(response.status(), `watch ${ticker}`).toBe(201);
  }

  async unwatch(ticker: string) {
    const response = await this.request.delete(`/api/watchlist/${ticker}`);
    expect(response.status(), `unwatch ${ticker}`).toBe(204);
  }

  /** No positions and the default watchlist in its original order. Cash and chat history remain. */
  async reset() {
    for (const position of (await this.portfolio()).positions) {
      await this.trade(position.ticker, 'sell', position.quantity);
    }
    const current = await this.watchlist();
    if (current.join() !== DEFAULT_TICKERS.join()) {
      for (const ticker of current) await this.unwatch(ticker);
      for (const ticker of DEFAULT_TICKERS) await this.watch(ticker);
    }
  }
}
