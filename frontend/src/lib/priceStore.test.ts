import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeEventSource, mockApi, mockEventSource, quote } from "@/test/fixtures";
import { PriceStore } from "./priceStore";

let store: PriceStore;
let disconnect: () => void;

beforeEach(() => {
  mockEventSource();
  vi.useFakeTimers();
  store = new PriceStore();
});
afterEach(() => {
  disconnect();
  vi.useRealTimers();
});

const settle = () => vi.advanceTimersByTimeAsync(0);
const urls = (mock: ReturnType<typeof mockApi>) => mock.mock.calls.map(([url]) => url);

describe("PriceStore", () => {
  it("follows the connection state and reconnects by itself once closed", () => {
    mockApi({});
    disconnect = store.connect();
    expect(store.getStatus()).toBe("reconnecting");
    FakeEventSource.latest.open();
    expect(store.getStatus()).toBe("connected");
    FakeEventSource.latest.fail(FakeEventSource.CONNECTING);
    expect(store.getStatus()).toBe("reconnecting");
    vi.advanceTimersByTime(10_000);
    expect(FakeEventSource.instances).toHaveLength(1); // the browser is retrying

    FakeEventSource.latest.fail(FakeEventSource.CLOSED);
    expect(store.getStatus()).toBe("disconnected");
    vi.advanceTimersByTime(2000);
    expect(FakeEventSource.instances).toHaveLength(2);
    FakeEventSource.latest.open();
    expect(store.getStatus()).toBe("connected");
  });

  it("loads all history once, then loads single tickers added later", async () => {
    const now = Date.now();
    const past = [{ time: new Date(now - 60_000).toISOString(), price: 90 }];
    const fetchMock = mockApi({
      "GET /api/prices/history": () => ({ body: { history: { AAPL: past } } }),
      "GET /api/prices/history?ticker=PYPL": () => ({ body: { history: { PYPL: past } } }),
    });
    disconnect = store.connect();
    FakeEventSource.latest.open();
    FakeEventSource.latest.send([quote("AAPL", 100)]); // arrives before the history
    await settle();
    expect(urls(fetchMock)).toEqual(["/api/prices/history"]);
    expect(store.getPoints("AAPL").map((p) => p.value)).toEqual([90, 100]);

    FakeEventSource.latest.send([quote("AAPL", 101), quote("PYPL", 70)]);
    await settle();
    FakeEventSource.latest.send([quote("AAPL", 101), quote("PYPL", 71)]);
    await settle();
    expect(urls(fetchMock)).toEqual(["/api/prices/history", "/api/prices/history?ticker=PYPL"]);
    expect(store.getPoints("PYPL").map((p) => p.value)).toEqual([90, 71]);
  });

  it("forgets tickers that are no longer in the stream", () => {
    mockApi({});
    disconnect = store.connect();
    store.applyPrices([quote("AAPL", 100), quote("PYPL", 70)]);
    store.applyPrices([quote("AAPL", 100)]);
    expect(store.getQuotes().has("PYPL")).toBe(false);
    expect(store.getPoints("PYPL")).toEqual([]);
  });
});
