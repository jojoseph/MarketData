import { vi } from "vitest";
import type { Portfolio, Quote } from "@/lib/types";

export function quote(ticker: string, price: number, change_percent = 0, timestamp = new Date().toISOString()): Quote {
  return { ticker, price, previous_price: price, direction: "flat", change_percent, timestamp };
}

export const emptyPortfolio: Portfolio = {
  cash_balance: 10000,
  positions_value: 0,
  total_value: 10000,
  unrealized_pnl: 0,
  unrealized_pnl_percent: 0,
  positions: [],
};

/** 10 AAPL bought at 100, now 110; 20 TSLA bought at 50, now 40. */
export const portfolio: Portfolio = {
  cash_balance: 8000,
  positions_value: 1900,
  total_value: 9900,
  unrealized_pnl: -100,
  unrealized_pnl_percent: -5,
  positions: [
    {
      ticker: "AAPL",
      quantity: 10,
      avg_cost: 100,
      current_price: 110,
      market_value: 1100,
      unrealized_pnl: 100,
      unrealized_pnl_percent: 10,
      weight: 57.9,
    },
    {
      ticker: "TSLA",
      quantity: 20,
      avg_cost: 50,
      current_price: 40,
      market_value: 800,
      unrealized_pnl: -200,
      unrealized_pnl_percent: -20,
      weight: 42.1,
    },
  ],
};

export type Reply = { status?: number; body?: unknown };
export type Routes = Record<string, (body: unknown) => Reply | Promise<Reply>>;

/** Replaces fetch with handlers keyed by "METHOD /path". Unknown routes return 404. */
export function mockApi(routes: Routes) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const handler = routes[`${init?.method ?? "GET"} ${url}`];
    const { status = 200, body = null } = handler
      ? await handler(init?.body ? JSON.parse(init.body as string) : undefined)
      : { status: 404, body: { error: { code: "not_found", message: "Not found" } } };
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export function apiError(status: number, code: string, message: string): Reply {
  return { status, body: { error: { code, message } } };
}

export class FakeEventSource {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;
  static instances: FakeEventSource[] = [];
  static get latest() {
    return FakeEventSource.instances.at(-1)!;
  }

  readyState = FakeEventSource.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
  }
  close() {
    this.readyState = FakeEventSource.CLOSED;
  }
  open() {
    this.readyState = FakeEventSource.OPEN;
    this.onopen?.();
  }
  send(prices: Quote[]) {
    this.onmessage?.({ data: JSON.stringify({ prices }) });
  }
  fail(readyState: number) {
    this.readyState = readyState;
    this.onerror?.();
  }
}

export function mockEventSource() {
  FakeEventSource.instances = [];
  vi.stubGlobal("EventSource", FakeEventSource);
}
