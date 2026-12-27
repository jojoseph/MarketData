"use client";

import { memo, useMemo } from "react";
import { usePoints } from "@/lib/priceStore";
import type { Point } from "@/lib/points";

const WIDTH = 100;
const HEIGHT = 24;
const PAD = 2;
const MAX_POINTS = 60;

export function sparklinePath(points: Point[]): string {
  if (points.length < 2) return "";
  const stride = Math.ceil(points.length / MAX_POINTS);
  // Count back from the end, so the latest price is always drawn.
  const shown = points.filter((_, i) => (points.length - 1 - i) % stride === 0);
  const values = shown.map((p) => p.value);
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  return shown
    .map((p, i) => {
      const x = (i / (shown.length - 1)) * WIDTH;
      const y = HEIGHT - PAD - ((p.value - min) / range) * (HEIGHT - 2 * PAD);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join("");
}

export const Sparkline = memo(function Sparkline({ ticker }: { ticker: string }) {
  const points = usePoints(ticker);
  const path = useMemo(() => sparklinePath(points), [points]);
  return (
    <svg
      role="img"
      aria-label={`${ticker} price, last 30 minutes`}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      className="h-6 w-full"
    >
      <path d={path} fill="none" stroke="var(--color-price)" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
    </svg>
  );
});
