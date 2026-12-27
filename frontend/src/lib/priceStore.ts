import { useSyncExternalStore } from "react";
import { api } from "./api";
import { appendPrice, mergeHistory, type Point } from "./points";
import type { Quote } from "./types";

export type ConnectionStatus = "connected" | "reconnecting" | "disconnected";

const RECONNECT_DELAY_MS = 2000;
const NO_POINTS: Point[] = [];

/**
 * Holds live prices outside React, so a price update re-renders only the
 * components that show that price.
 */
export class PriceStore {
  private listeners = new Set<() => void>();
  private quotes: ReadonlyMap<string, Quote> = new Map();
  private points = new Map<string, Point[]>();
  private historyRequested = new Set<string>();
  private loadingAllHistory = false;
  private status: ConnectionStatus = "reconnecting";
  private source: EventSource | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getQuotes = () => this.quotes;
  getStatus = () => this.status;
  getPoints = (ticker: string) => this.points.get(ticker) ?? NO_POINTS;

  /** Opens the stream; returns a function that closes it. */
  connect(): () => void {
    this.open();
    return () => {
      clearTimeout(this.retryTimer);
      this.source?.close();
      this.source = null;
    };
  }

  private open() {
    const source = new EventSource("/api/stream/prices");
    this.source = source;
    this.setStatus("reconnecting");

    source.onopen = () => {
      this.setStatus("connected");
      // Reload on every connect, to fill any gap left by a disconnection.
      void this.loadAllHistory();
    };
    source.onmessage = (event: MessageEvent<string>) => {
      this.applyPrices((JSON.parse(event.data) as { prices: Quote[] }).prices);
    };
    source.onerror = () => {
      if (source.readyState !== EventSource.CLOSED) {
        this.setStatus("reconnecting");
        return;
      }
      // The browser has given up on this connection, so start a new one.
      this.setStatus("disconnected");
      clearTimeout(this.retryTimer);
      this.retryTimer = setTimeout(() => this.open(), RECONNECT_DELAY_MS);
    };
  }

  /** Applies one stream event, which always holds every tracked ticker. */
  applyPrices(prices: Quote[]) {
    const next = new Map<string, Quote>();
    for (const quote of prices) {
      const old = this.quotes.get(quote.ticker);
      const unchanged = old && old.price === quote.price && old.change_percent === quote.change_percent;
      next.set(quote.ticker, unchanged ? old : quote);
      this.points.set(quote.ticker, appendPrice(this.getPoints(quote.ticker), quote.timestamp, quote.price));
      if (!this.loadingAllHistory && !this.historyRequested.has(quote.ticker)) void this.loadHistory(quote.ticker);
    }
    for (const ticker of this.points.keys()) {
      if (next.has(ticker)) continue;
      this.points.delete(ticker);
      this.historyRequested.delete(ticker);
    }
    this.quotes = next;
    this.notify();
  }

  private async loadAllHistory() {
    this.loadingAllHistory = true;
    this.historyRequested.clear();
    await this.loadHistory();
    this.loadingAllHistory = false;
  }

  private async loadHistory(ticker?: string) {
    if (ticker) this.historyRequested.add(ticker);
    try {
      const history = await api.priceHistory(ticker);
      for (const [name, points] of Object.entries(history)) {
        this.historyRequested.add(name);
        this.points.set(name, mergeHistory(points, this.getPoints(name)));
      }
      this.notify();
    } catch {
      // Charts still fill from live prices; the next connection tries again.
    }
  }

  private setStatus(status: ConnectionStatus) {
    this.status = status;
    this.notify();
  }

  private notify() {
    this.listeners.forEach((listener) => listener());
  }
}

export const priceStore = new PriceStore();

const NO_QUOTES: ReadonlyMap<string, Quote> = new Map();

export function useQuotes() {
  return useSyncExternalStore(priceStore.subscribe, priceStore.getQuotes, () => NO_QUOTES);
}

export function useQuote(ticker: string): Quote | undefined {
  return useSyncExternalStore(
    priceStore.subscribe,
    () => priceStore.getQuotes().get(ticker),
    () => undefined,
  );
}

export function usePoints(ticker: string): Point[] {
  return useSyncExternalStore(
    priceStore.subscribe,
    () => priceStore.getPoints(ticker),
    () => NO_POINTS,
  );
}

export function useConnectionStatus(): ConnectionStatus {
  return useSyncExternalStore(priceStore.subscribe, priceStore.getStatus, () => "reconnecting" as const);
}
