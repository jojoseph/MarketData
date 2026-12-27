import type { ChatActions, ChatMessage, Portfolio, PricePoint, Quote, Side, Snapshot, TradeResult } from "./types";

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("network_error", "Can't reach the server. Check that it is running, then try again.");
  }
  if (response.status === 204) return undefined as T;

  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new ApiError(
      data?.error?.code ?? "unexpected_response",
      data?.error?.message ?? `The server returned an unexpected response (${response.status}).`,
    );
  }
  return data as T;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

export const api = {
  watchlist: () => request<{ tickers: Quote[] }>("/api/watchlist").then((r) => r.tickers),
  addTicker: (ticker: string) => request<Quote>("/api/watchlist", "POST", { ticker }),
  removeTicker: (ticker: string) => request<void>(`/api/watchlist/${encodeURIComponent(ticker)}`, "DELETE"),
  priceHistory: (ticker?: string) =>
    request<{ history: Record<string, PricePoint[]> }>(
      ticker ? `/api/prices/history?ticker=${encodeURIComponent(ticker)}` : "/api/prices/history",
    ).then((r) => r.history),
  portfolio: () => request<Portfolio>("/api/portfolio"),
  portfolioHistory: () => request<{ snapshots: Snapshot[] }>("/api/portfolio/history").then((r) => r.snapshots),
  trade: (ticker: string, quantity: number, side: Side) =>
    request<TradeResult>("/api/portfolio/trade", "POST", { ticker, quantity, side }),
  chatMessages: () => request<{ messages: ChatMessage[] }>("/api/chat").then((r) => r.messages),
  sendChat: (message: string) => request<{ message: string; actions: ChatActions }>("/api/chat", "POST", { message }),
};
