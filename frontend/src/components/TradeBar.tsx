"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { formatMoney, formatQuantity } from "@/lib/format";
import { useQuote } from "@/lib/priceStore";
import type { Side } from "@/lib/types";

export function TradeBar({ selected, onTraded }: { selected: string | null; onTraded: () => void }) {
  const [ticker, setTicker] = useState(selected ?? "");
  const [lastSelected, setLastSelected] = useState(selected);
  const [quantity, setQuantity] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // Selecting a ticker elsewhere fills it in here.
  if (selected !== lastSelected) {
    setLastSelected(selected);
    setTicker(selected ?? "");
    setError(null);
    setDone(null);
  }

  const symbol = ticker.trim();
  const amount = Number(quantity);
  const quote = useQuote(symbol);
  const estimate = quote && amount > 0 ? quote.price * amount : null;

  async function trade(side: Side) {
    setDone(null);
    if (!symbol) return setError("Enter a ticker to trade.");
    if (!(amount > 0)) return setError("Enter a quantity greater than zero.");
    setBusy(true);
    setError(null);
    try {
      const { trade: filled } = await api.trade(symbol, amount, side);
      const verb = side === "buy" ? "Bought" : "Sold";
      setDone(`${verb} ${formatQuantity(filled.quantity)} ${filled.ticker} at ${formatMoney(filled.price)}`);
      setQuantity("");
      onTraded();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Trade" className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-panel px-3 py-2">
      <label className="flex items-center gap-2">
        <span className="text-muted">Ticker</span>
        <input
          data-testid="trade-ticker"
          autoComplete="off"
          spellCheck={false}
          value={ticker}
          onChange={(event) => setTicker(event.target.value.toUpperCase())}
          className="field w-20 font-semibold"
        />
      </label>
      <label className="flex items-center gap-2">
        <span className="text-muted">Quantity</span>
        <input
          data-testid="trade-quantity"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          className="field w-24 text-right"
        />
      </label>
      <div className="flex gap-2">
        <button type="button" data-testid="trade-buy" disabled={busy} onClick={() => trade("buy")} className="submit w-18">
          Buy
        </button>
        <button
          type="button"
          data-testid="trade-sell"
          disabled={busy}
          onClick={() => trade("sell")}
          className="submit w-18 bg-transparent"
        >
          Sell
        </button>
      </div>
      <div className="min-w-0 flex-1 basis-40">
        {error ? (
          <p role="alert" data-testid="trade-error" className="text-down">
            {error}
          </p>
        ) : (
          <p role="status" className={done ? "" : "text-muted"}>
            {done ?? (estimate === null ? "Market order, no fees" : `About ${formatMoney(estimate)}`)}
          </p>
        )}
      </div>
    </section>
  );
}
