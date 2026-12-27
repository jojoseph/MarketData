"use client";

import { useMemo } from "react";
import { formatMoney, formatSignedMoney, formatSignedPercent, toneOf } from "@/lib/format";
import { useLivePortfolio } from "@/lib/portfolio";
import { treemap } from "@/lib/treemap";
import type { Portfolio, Position } from "@/lib/types";
import type { Resource } from "@/lib/useResource";
import { useSize } from "@/lib/useSize";
import { LoadError, Panel, PanelMessage } from "./Panel";

const FULL_COLOR_PERCENT = 3;

/** Gray at zero, with green or red growing stronger up to a 3% move. */
export function tileColor(pnl: number, percent: number): string {
  const tone = toneOf(pnl);
  if (tone === "zero") return "var(--color-tile-zero)";
  const strength = Math.min(1, Math.abs(percent) / FULL_COLOR_PERCENT);
  const hue = tone === "positive" ? "var(--color-tile-up)" : "var(--color-tile-down)";
  return `color-mix(in oklab, ${hue} ${Math.round(45 + 55 * strength)}%, var(--color-tile-zero))`;
}

/** Places tiles by the server's market values, so they do not shift with every price update. */
function useLayout(positions: Position[], width: number, height: number) {
  return useMemo(() => {
    const sorted = positions.filter((p) => p.market_value > 0).sort((a, b) => b.market_value - a.market_value);
    const rects = treemap(sorted.map((p) => p.market_value), width, height);
    return sorted.flatMap((p, i) => (rects[i] ? [{ ticker: p.ticker, rect: rects[i] }] : []));
  }, [positions, width, height]);
}

const NO_POSITIONS: Position[] = [];

interface HeatmapProps {
  portfolio: Resource<Portfolio>;
  onSelect: (ticker: string) => void;
}

export function Heatmap({ portfolio, onSelect }: HeatmapProps) {
  const live = useLivePortfolio(portfolio.data);
  const { ref, width, height } = useSize<HTMLDivElement>({ width: 400, height: 200 });
  const layout = useLayout(portfolio.data?.positions ?? NO_POSITIONS, width, height);
  const byTicker = new Map(live?.positions.map((p) => [p.ticker, p]));

  return (
    <Panel title="Portfolio heatmap" testId="heatmap" className="h-full">
      <div ref={ref} className="relative mx-3 mb-3 flex min-h-0 flex-1 overflow-hidden">
        {live === null ? (
          portfolio.error ? (
            <LoadError message={portfolio.error} onRetry={portfolio.reload} />
          ) : (
            <PanelMessage>Loading positions…</PanelMessage>
          )
        ) : layout.length === 0 ? (
          <PanelMessage>Each position you buy appears here, sized by its share of your holdings.</PanelMessage>
        ) : (
          layout.map(({ ticker, rect }) => {
            const p = byTicker.get(ticker);
            if (!p) return null;
            const percent = formatSignedPercent(p.unrealized_pnl_percent);
            const summary = `${ticker}: ${formatMoney(p.market_value)}, ${p.weight.toFixed(1)}% of holdings, ${formatSignedMoney(p.unrealized_pnl)} (${percent})`;
            return (
              <button
                key={ticker}
                type="button"
                data-testid={`heatmap-tile-${ticker}`}
                data-pnl={toneOf(p.unrealized_pnl)}
                title={summary}
                aria-label={summary}
                onClick={() => onSelect(ticker)}
                style={{
                  left: rect.x,
                  top: rect.y,
                  width: Math.max(rect.width - 2, 1),
                  height: Math.max(rect.height - 2, 1),
                  background: tileColor(p.unrealized_pnl, p.unrealized_pnl_percent),
                }}
                className="absolute grid place-content-center overflow-hidden rounded-[2px] text-center leading-tight text-white hover:brightness-115 focus-visible:-outline-offset-2 focus-visible:outline-white"
              >
                {rect.width > 44 && rect.height > 22 && <span className="font-semibold">{ticker}</span>}
                {rect.width > 58 && rect.height > 40 && <span className="type-narrow">{percent}</span>}
              </button>
            );
          })
        )}
      </div>
    </Panel>
  );
}
