"use client";

import { AreaSeries, createChart, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef } from "react";
import { baseChartOptions, chartColors } from "@/lib/chartOptions";
import type { Point } from "@/lib/points";
import { priceStore, usePoints, useQuote } from "@/lib/priceStore";
import { Change } from "./Change";
import { Price } from "./Price";

const toChart = (p: Point) => ({ time: p.time as UTCTimestamp, value: p.value });

/** Draws the ticker's points: updates the latest one in place, and reloads all when a new one starts. */
function drawLive(series: ISeriesApi<"Area">, ticker: string, onReload: () => void): () => void {
  let drawn: Point[] = [];
  const draw = () => {
    const points = priceStore.getPoints(ticker);
    if (points === drawn) return;
    const last = points.at(-1);
    const sameShape =
      last && drawn.length === points.length && drawn[0] === points[0] && drawn.at(-1)?.time === last.time;
    if (sameShape) {
      series.update(toChart(last));
    } else {
      series.setData(points.map(toChart));
      onReload();
    }
    drawn = points;
  };
  series.setData([]);
  draw();
  return priceStore.subscribe(draw);
}

function ChartCanvas({ ticker }: { ticker: string }) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<{ series: ISeriesApi<"Area">; fit: () => void } | null>(null);

  useEffect(() => {
    if (!container.current) return;
    const api = createChart(container.current, baseChartOptions);
    const series = api.addSeries(AreaSeries, {
      lineColor: chartColors.price,
      lineWidth: 2,
      topColor: "rgba(32, 157, 215, 0.22)",
      bottomColor: "rgba(32, 157, 215, 0)",
    });
    const fit = () => api.timeScale().fitContent();
    api.timeScale().subscribeSizeChange(fit);
    chart.current = { series, fit };
    return () => {
      chart.current = null;
      api.remove();
    };
  }, []);

  useEffect(() => {
    if (chart.current) return drawLive(chart.current.series, ticker, chart.current.fit);
  }, [ticker]);

  return <div ref={container} className="absolute inset-0" />;
}

function range(points: Point[]) {
  const values = points.map((p) => p.value);
  return { low: Math.min(...values), high: Math.max(...values) };
}

export function MainChart({ ticker }: { ticker: string | null }) {
  const quote = useQuote(ticker ?? "");
  const points = usePoints(ticker ?? "");
  const { low, high } = range(points);

  return (
    <section
      aria-label={ticker ? `${ticker} price chart` : "Price chart"}
      data-testid="main-chart"
      data-ticker={ticker ?? ""}
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-panel"
    >
      <header className="flex min-h-16 flex-wrap items-baseline gap-x-5 gap-y-1 px-3 pt-3 pb-1">
        <h2 className="type-wide text-2xl leading-none font-bold">{ticker ?? "No ticker selected"}</h2>
        {ticker && quote && (
          <>
            <Price
              key={ticker}
              value={quote.price}
              className="type-wide -mx-1 px-1 text-2xl leading-none font-semibold"
            />
            <Change percent={quote.change_percent} className="text-base font-medium" />
          </>
        )}
        {points.length > 0 && (
          <p className="ml-auto text-muted">
            30-minute range <span className="text-ink">{low.toFixed(2)}</span> to{" "}
            <span className="text-ink">{high.toFixed(2)}</span>
          </p>
        )}
      </header>
      <div className="relative min-h-0 flex-1">
        {ticker && <ChartCanvas ticker={ticker} />}
        {points.length === 0 && (
          <p className="absolute inset-0 z-10 grid place-items-center bg-panel text-muted">
            {ticker ? "Waiting for prices…" : "Add a ticker to the watchlist to see its chart."}
          </p>
        )}
      </div>
    </section>
  );
}
