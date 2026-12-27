"use client";

import { formatPrice, formatQuantity, formatSignedMoney, formatSignedPercent, toneOf, toneText } from "@/lib/format";
import { useLivePortfolio } from "@/lib/portfolio";
import type { Portfolio } from "@/lib/types";
import type { Resource } from "@/lib/useResource";
import { LoadError, Panel, PanelMessage } from "./Panel";
import { Price } from "./Price";

const columns = ["Ticker", "Quantity", "Avg cost", "Price", "Unrealized P&L", "% change"];

interface PositionsTableProps {
  portfolio: Resource<Portfolio>;
  selected: string | null;
  onSelect: (ticker: string) => void;
}

export function PositionsTable({ portfolio, selected, onSelect }: PositionsTableProps) {
  const live = useLivePortfolio(portfolio.data);

  return (
    <Panel title="Positions" className="h-full">
      <div className="flex min-h-0 flex-1 flex-col overflow-auto">
        <table data-testid="positions-table" className="type-narrow w-full text-right whitespace-nowrap">
          <thead className="sticky top-0 bg-panel text-muted">
            <tr className="border-b border-line">
              {columns.map((name) => (
                <th key={name} scope="col" className="px-1.5 py-1 font-normal first:pl-3 first:text-left last:pr-3">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {live?.positions.map((p) => {
              const tone = toneText[toneOf(p.unrealized_pnl)];
              return (
                <tr
                  key={p.ticker}
                  data-testid={`position-row-${p.ticker}`}
                  onClick={() => onSelect(p.ticker)}
                  className={`cursor-pointer ${p.ticker === selected ? "bg-raised" : "hover:bg-raised/60"}`}
                >
                  <td className="py-1.5 pr-1.5 pl-3 text-left">
                    <button type="button" aria-label={`Show ${p.ticker} chart`} className="font-semibold">
                      {p.ticker}
                    </button>
                  </td>
                  <td data-testid={`position-quantity-${p.ticker}`} className="px-1.5">
                    {formatQuantity(p.quantity)}
                  </td>
                  <td className="px-1.5">{formatPrice(p.avg_cost)}</td>
                  <td className="px-1">
                    <Price value={p.current_price} className="px-1" />
                  </td>
                  <td className={`px-1.5 ${tone}`}>{formatSignedMoney(p.unrealized_pnl)}</td>
                  <td className={`pr-3 pl-1.5 ${tone}`}>{formatSignedPercent(p.unrealized_pnl_percent)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {live === null ? (
          portfolio.error ? (
            <LoadError message={portfolio.error} onRetry={portfolio.reload} />
          ) : (
            <PanelMessage>Loading positions…</PanelMessage>
          )
        ) : (
          live.positions.length === 0 && (
            <PanelMessage>No positions yet. Enter a quantity above and choose Buy.</PanelMessage>
          )
        )}
      </div>
    </Panel>
  );
}
