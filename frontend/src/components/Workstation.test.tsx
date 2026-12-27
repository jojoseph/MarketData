import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { priceStore } from "@/lib/priceStore";
import type { Portfolio, Quote } from "@/lib/types";
import { apiError, emptyPortfolio, FakeEventSource, mockApi, mockEventSource, portfolio, quote, type Routes } from "@/test/fixtures";
import { Workstation } from "./Workstation";

beforeEach(() => {
  mockEventSource();
  priceStore.applyPrices([]); // the store is shared by all tests
});

interface Options {
  tickers?: Quote[];
  held?: Portfolio;
  routes?: Routes;
}

async function setup({ tickers = [quote("AAPL", 110), quote("MSFT", 400)], held = emptyPortfolio, routes }: Options = {}) {
  const fetchMock = mockApi({
    "GET /api/watchlist": () => ({ body: { tickers } }),
    "GET /api/portfolio": () => ({ body: held }),
    "GET /api/portfolio/history": () => ({
      body: { snapshots: [{ total_value: 10000, recorded_at: "2026-12-27T10:00:00.000Z" }] },
    }),
    "GET /api/prices/history": () => ({ body: { history: {} } }),
    "GET /api/chat": () => ({ body: { messages: [] } }),
    ...routes,
  });
  render(<Workstation />);
  await waitFor(() => expect(screen.getByTestId("cash-balance")).not.toHaveTextContent("–"));
  const stream = (prices: Quote[]) => act(() => FakeEventSource.latest.send(prices));
  act(() => FakeEventSource.latest.open());
  return { fetchMock, stream, user: userEvent.setup() };
}

describe("watchlist", () => {
  it("shows tickers with live prices and selects the first one", async () => {
    const { stream } = await setup();
    stream([quote("AAPL", 111.5, 1.25), quote("MSFT", 399, -0.25), quote("HELD", 5)]);
    expect(screen.getByTestId("watchlist-price-AAPL")).toHaveTextContent("111.50");
    expect(screen.getByTestId("watchlist-price-AAPL")).toHaveAttribute("data-flash", "up");
    expect(screen.getByTestId("watchlist-row-AAPL")).toHaveTextContent("+1.25%");
    expect(screen.getByTestId("watchlist-row-MSFT")).toHaveTextContent("−0.25%");
    expect(screen.queryByTestId("watchlist-row-HELD")).not.toBeInTheDocument();
    expect(screen.getByTestId("main-chart")).toHaveAttribute("data-ticker", "AAPL");
    expect(screen.getByTestId("connection-status")).toHaveAttribute("data-status", "connected");
  });

  it("adds a ticker", async () => {
    const tickers = [quote("AAPL", 110)];
    const { user, fetchMock } = await setup({
      tickers,
      routes: {
        "POST /api/watchlist": () => {
          tickers.push(quote("PYPL", 70));
          return { status: 201, body: quote("PYPL", 70) };
        },
      },
    });
    await user.type(screen.getByTestId("watchlist-add-input"), "pypl{Enter}");
    expect(await screen.findByTestId("watchlist-row-PYPL")).toBeInTheDocument();
    expect(screen.getByTestId("watchlist-add-input")).toHaveValue("");
    expect(fetchMock).toHaveBeenCalledWith("/api/watchlist", expect.objectContaining({ body: '{"ticker":"PYPL"}' }));
  });

  it("shows the API message when adding fails", async () => {
    const { user } = await setup({
      routes: { "POST /api/watchlist": () => apiError(409, "already_exists", "AAPL is already on the watchlist.") },
    });
    await user.type(screen.getByTestId("watchlist-add-input"), "AAPL{Enter}");
    expect(await screen.findByTestId("watchlist-error")).toHaveTextContent("AAPL is already on the watchlist.");
  });

  it("removes the selected ticker and selects the first remaining one", async () => {
    const tickers = [quote("AAPL", 110), quote("MSFT", 400)];
    const { user } = await setup({
      tickers,
      routes: {
        "DELETE /api/watchlist/MSFT": () => {
          tickers.pop();
          return { status: 204 };
        },
      },
    });
    await user.click(screen.getByTestId("watchlist-row-MSFT"));
    expect(screen.getByTestId("main-chart")).toHaveAttribute("data-ticker", "MSFT");
    expect(screen.getByTestId("trade-ticker")).toHaveValue("MSFT");
    await user.click(screen.getByTestId("watchlist-remove-MSFT"));
    await waitFor(() => expect(screen.queryByTestId("watchlist-row-MSFT")).not.toBeInTheDocument());
    expect(screen.getByTestId("main-chart")).toHaveAttribute("data-ticker", "AAPL");
  });

  it("explains an empty watchlist", async () => {
    await setup({ tickers: [] });
    expect(screen.getByText(/Your watchlist is empty/)).toBeInTheDocument();
    expect(screen.getByTestId("main-chart")).toHaveAttribute("data-ticker", "");
  });

  it("offers a retry when loading fails", async () => {
    let fail = true;
    const { user } = await setup({
      routes: {
        "GET /api/watchlist": () =>
          fail ? apiError(500, "server_error", "Database is locked.") : { body: { tickers: [quote("AAPL", 110)] } },
      },
    });
    expect(screen.getByText("Database is locked.")).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("watchlist-row-AAPL")).toBeInTheDocument();
  });
});

describe("portfolio", () => {
  it("recomputes totals, positions and heatmap from live prices", async () => {
    const { stream } = await setup({ held: portfolio });
    expect(screen.getByTestId("total-value")).toHaveTextContent("$9,900.00");
    expect(screen.getByTestId("heatmap-tile-TSLA")).toHaveAttribute("data-pnl", "negative");

    stream([quote("AAPL", 100), quote("TSLA", 60), quote("MSFT", 400)]);
    expect(screen.getByTestId("total-value")).toHaveTextContent("$10,200.00");
    expect(screen.getByTestId("cash-balance")).toHaveTextContent("$8,000.00");
    expect(screen.getByTestId("heatmap-tile-AAPL")).toHaveAttribute("data-pnl", "zero");
    expect(screen.getByTestId("heatmap-tile-TSLA")).toHaveAttribute("data-pnl", "positive");
    const row = screen.getByTestId("position-row-TSLA");
    expect(row).toHaveTextContent("+$200.00");
    expect(row).toHaveTextContent("+20.00%");
    expect(screen.getByTestId("position-quantity-TSLA")).toHaveTextContent("20");
    expect(screen.getByTestId("pnl-chart")).toHaveAttribute("data-points", "1");
  });

  it("selects a held ticker that is not watched from the positions table", async () => {
    const { user } = await setup({ held: portfolio });
    await user.click(within(screen.getByTestId("position-row-TSLA")).getByRole("button"));
    expect(screen.getByTestId("main-chart")).toHaveAttribute("data-ticker", "TSLA");
  });

  it("buys shares and refreshes the portfolio", async () => {
    let bought: unknown;
    const { user } = await setup({
      routes: {
        "GET /api/portfolio": () => ({ body: bought ? portfolio : emptyPortfolio }),
        "POST /api/portfolio/trade": (body) => {
          bought = body;
          return {
            body: { trade: { id: "1", ticker: "AAPL", side: "buy", quantity: 10, price: 100, executed_at: "" }, cash_balance: 8000 },
          };
        },
      },
    });
    expect(screen.getByText(/No positions yet/)).toBeInTheDocument();
    await user.type(screen.getByTestId("trade-quantity"), "10");
    await user.click(screen.getByTestId("trade-buy"));
    expect(await screen.findByTestId("position-row-AAPL")).toBeInTheDocument();
    expect(bought).toEqual({ ticker: "AAPL", quantity: 10, side: "buy" });
    expect(screen.getByText("Bought 10 AAPL at $100.00")).toBeInTheDocument();
    expect(screen.getByTestId("cash-balance")).toHaveTextContent("$8,000.00");
  });

  it("shows trade errors from the form and from the API", async () => {
    const { user } = await setup({
      routes: { "POST /api/portfolio/trade": () => apiError(400, "insufficient_shares", "You own 0 AAPL.") },
    });
    await user.click(screen.getByTestId("trade-sell"));
    expect(screen.getByTestId("trade-error")).toHaveTextContent("Enter a quantity greater than zero.");
    await user.type(screen.getByTestId("trade-quantity"), "5");
    await user.click(screen.getByTestId("trade-sell"));
    await waitFor(() => expect(screen.getByTestId("trade-error")).toHaveTextContent("You own 0 AAPL."));
  });
});

it("collapses and reopens the chat panel", async () => {
  const { user } = await setup();
  expect(screen.getByTestId("chat-panel")).toBeVisible();
  await user.click(screen.getByTestId("chat-toggle"));
  expect(screen.getByTestId("chat-panel")).not.toBeVisible();
  await user.click(screen.getByTestId("chat-toggle"));
  expect(screen.getByTestId("chat-panel")).toBeVisible();
});
