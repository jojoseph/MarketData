"use client";

import { BaselineSeries, createChart, LineStyle, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useMemo, useRef } from "react";
import { baseChartOptions, chartColors } from "@/lib/chartOptions";
import { formatMoney } from "@/lib/format";
import type { Point } from "@/lib/points";
import type { Snapshot } from "@/lib/types";
import type { Resource } from "@/lib/useResource";
import { Change } from "./Change";
import { LoadError, Panel, PanelMessage } from "./Panel";

const STARTING_CASH = 10_000;

/** Chart times must be unique, so only the last snapshot in each second is kept. */
export function snapshotPoints(snapshots: Snapshot[]): Point[] {
  const byTime = new Map<number, number>();
  for (const s of snapshots) byTime.set(Math.floor(Date.parse(s.recorded_at) / 1000), s.total_value);
  return [...byTime].map(([time, value]) => ({ time, value })).sort((a, b) => a.time - b.time);
}

function ChartCanvas({ points }: { points: Point[] }) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<{ series: ISeriesApi<"Baseline">; fit: () => void } | null>(null);

  useEffect(() => {
    if (!container.current) return;
    const api = createChart(container.current, {
      ...baseChartOptions,
      layout: { ...baseChartOptions.layout, attributionLogo: false }, // the main chart carries the logo
    });
    const series = api.addSeries(BaselineSeries, {
      baseValue: { type: "price", price: STARTING_CASH },
      lineWidth: 2,
      topLineColor: chartColors.up,
      topFillColor1: "rgba(39, 184, 143, 0.2)",
      topFillColor2: "rgba(39, 184, 143, 0.02)",
      bottomLineColor: chartColors.down,
      bottomFillColor1: "rgba(240, 102, 106, 0.02)",
      bottomFillColor2: "rgba(240, 102, 106, 0.2)",
      priceLineVisible: false,
      priceFormat: { type: "custom", formatter: formatMoney, minMove: 0.01 },
    });
    series.createPriceLine({
      price: STARTING_CASH,
      color: chartColors.muted,
      lineWidth: 1,
      lineStyle: LineStyle.Solid,
      axisLabelVisible: false,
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
    if (!chart.current) return;
    chart.current.series.applyOptions({ pointMarkersVisible: points.length < 3 });
    chart.current.series.setData(points.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
    chart.current.fit();
  }, [points]);

  return <div ref={container} className="absolute inset-0" />;
}

export function PnlChart({ history }: { history: Resource<Snapshot[]> }) {
  const points = useMemo(() => snapshotPoints(history.data ?? []), [history.data]);
  const last = points.at(-1);
  const gain = last ? last.value - STARTING_CASH : 0;

  return (
    <Panel
      title="Portfolio value"
      className="h-full"
      aside={
        last && (
          <p className="type-narrow whitespace-nowrap text-muted">
            <Change money={gain} percent={(gain / STARTING_CASH) * 100} /> since start
          </p>
        )
      }
    >
      <div data-testid="pnl-chart" data-points={points.length} className="relative flex min-h-0 flex-1">
        {points.length > 0 ? (
          <ChartCanvas points={points} />
        ) : history.error ? (
          <LoadError message={history.error} onRetry={history.reload} />
        ) : (
          <PanelMessage>
            {history.data ? "The first point appears within 30 seconds." : "Loading portfolio history…"}
          </PanelMessage>
        )}
      </div>
    </Panel>
  );
}
