import { useMemo } from "react";
import { useQuotes } from "./priceStore";
import type { Portfolio, Quote } from "./types";

const percent = (part: number, whole: number) => (whole === 0 ? 0 : (part / whole) * 100);

/** Revalues the portfolio at live prices; quantities, costs and cash come from the server. */
export function revalue(portfolio: Portfolio, quotes: ReadonlyMap<string, Quote>): Portfolio {
  const priced = portfolio.positions.map((p) => {
    const price = quotes.get(p.ticker)?.price ?? p.current_price;
    const pnl = (price - p.avg_cost) * p.quantity;
    return {
      ...p,
      current_price: price,
      market_value: price * p.quantity,
      unrealized_pnl: pnl,
      unrealized_pnl_percent: percent(pnl, p.avg_cost * p.quantity),
    };
  });
  const value = priced.reduce((sum, p) => sum + p.market_value, 0);
  const pnl = priced.reduce((sum, p) => sum + p.unrealized_pnl, 0);
  return {
    cash_balance: portfolio.cash_balance,
    positions_value: value,
    total_value: portfolio.cash_balance + value,
    unrealized_pnl: pnl,
    unrealized_pnl_percent: percent(pnl, value - pnl),
    positions: priced.map((p) => ({ ...p, weight: percent(p.market_value, value) })),
  };
}

export function useLivePortfolio(portfolio: Portfolio | null): Portfolio | null {
  const quotes = useQuotes();
  return useMemo(() => portfolio && revalue(portfolio, quotes), [portfolio, quotes]);
}
