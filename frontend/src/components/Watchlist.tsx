"use client";

import { memo, useState, type FormEvent } from "react";
import { api, errorMessage } from "@/lib/api";
import { useQuote } from "@/lib/priceStore";
import type { Quote } from "@/lib/types";
import type { Resource } from "@/lib/useResource";
import { Change } from "./Change";
import { LoadError, Panel, PanelMessage } from "./Panel";
import { Price } from "./Price";
import { Sparkline } from "./Sparkline";

interface RowProps {
  item: Quote;
  selected: boolean;
  onSelect: (ticker: string) => void;
  onRemove: (ticker: string) => void;
}

const WatchlistRow = memo(function WatchlistRow({ item, selected, onSelect, onRemove }: RowProps) {
  const { ticker } = item;
  const quote = useQuote(ticker) ?? item;
  return (
    <li
      data-testid={`watchlist-row-${ticker}`}
      onClick={() => onSelect(ticker)}
      className={`grid h-9 cursor-pointer grid-cols-[3.2rem_minmax(2rem,1fr)_3.7rem_3.7rem_1.5rem] items-center gap-1.5 border-l-[3px] pr-1 pl-2 ${
        selected ? "border-brand bg-raised" : "border-transparent hover:bg-raised/60"
      }`}
    >
      <button type="button" aria-pressed={selected} aria-label={`Show ${ticker} chart`} className="text-left font-semibold">
        {ticker}
      </button>
      <Sparkline ticker={ticker} />
      <Price value={quote.price} testId={`watchlist-price-${ticker}`} className="justify-self-end px-1 font-medium" />
      <Change percent={quote.change_percent} className="type-narrow text-right" />
      <button
        type="button"
        data-testid={`watchlist-remove-${ticker}`}
        aria-label={`Remove ${ticker} from watchlist`}
        onClick={(event) => {
          event.stopPropagation();
          onRemove(ticker);
        }}
        className="size-6 rounded-[3px] text-base leading-none text-muted hover:bg-line hover:text-ink"
      >
        ×
      </button>
    </li>
  );
});

interface WatchlistProps {
  watchlist: Resource<Quote[]>;
  selected: string | null;
  onSelect: (ticker: string) => void;
}

export function Watchlist({ watchlist, selected, onSelect }: WatchlistProps) {
  const { data, error: loadError, reload } = watchlist;
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  async function add(event: FormEvent) {
    event.preventDefault();
    const ticker = draft.trim();
    if (!ticker) {
      setError("Enter a ticker to add, such as PYPL.");
      return;
    }
    setAdding(true);
    setError(null);
    try {
      await api.addTicker(ticker);
      setDraft("");
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setAdding(false);
    }
  }

  async function remove(ticker: string) {
    setError(null);
    try {
      await api.removeTicker(ticker);
    } catch (e) {
      setError(errorMessage(e));
    }
    await reload();
  }

  return (
    <Panel title="Watchlist" testId="watchlist" className="h-full">
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {data === null ? (
          loadError ? (
            <LoadError message={loadError} onRetry={reload} />
          ) : (
            <PanelMessage>Loading watchlist…</PanelMessage>
          )
        ) : data.length === 0 ? (
          <PanelMessage>Your watchlist is empty. Add a ticker below to follow its price.</PanelMessage>
        ) : (
          <ul>
            {data.map((item) => (
              <WatchlistRow
                key={item.ticker}
                item={item}
                selected={item.ticker === selected}
                onSelect={onSelect}
                onRemove={remove}
              />
            ))}
          </ul>
        )}
      </div>
      <form onSubmit={add} noValidate className="shrink-0 border-t border-line p-2">
        <div className="flex gap-2">
          <input
            data-testid="watchlist-add-input"
            aria-label="Ticker to add"
            placeholder="Add a ticker"
            autoComplete="off"
            spellCheck={false}
            value={draft}
            onChange={(event) => setDraft(event.target.value.toUpperCase())}
            className="field flex-1"
          />
          <button type="submit" data-testid="watchlist-add-button" disabled={adding} className="submit">
            Add
          </button>
        </div>
        {error && (
          <p role="alert" data-testid="watchlist-error" className="mt-1.5 text-down">
            {error}
          </p>
        )}
      </form>
    </Panel>
  );
}
