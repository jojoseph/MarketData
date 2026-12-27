import type { PricePoint } from "./types";

/** A chart point. `time` is in whole UTC seconds, aligned to 5-second steps. */
export interface Point {
  time: number;
  value: number;
}

const STEP_SECONDS = 5;
const WINDOW_SECONDS = 30 * 60;

function toStep(timestamp: string): number {
  return Math.floor(Date.parse(timestamp) / 1000 / STEP_SECONDS) * STEP_SECONDS;
}

function dropOld(points: Point[]): Point[] {
  const oldest = (points.at(-1)?.time ?? 0) - WINDOW_SECONDS;
  const first = points.findIndex((p) => p.time > oldest);
  return first > 0 ? points.slice(first) : points;
}

/** Updates the latest point in place, or starts a new one when a new 5-second step begins. */
export function appendPrice(points: Point[], timestamp: string, value: number): Point[] {
  const time = toStep(timestamp);
  const last = points.at(-1);
  if (!last || time > last.time) return dropOld([...points, { time, value }]);
  if (time < last.time || value === last.value) return points;
  return [...points.slice(0, -1), { time, value }];
}

/**
 * Combines fetched history with the live points received since. Times in the
 * result are unique and ascending. History replaces older live points, because
 * the server may have restarted with new prices.
 */
export function mergeHistory(history: PricePoint[], live: Point[]): Point[] {
  const byTime = new Map(history.map((p) => [toStep(p.time), p.price]));
  const newest = Math.max(0, ...byTime.keys());
  for (const p of live) if (p.time >= newest) byTime.set(p.time, p.value);
  const points = [...byTime].map(([time, value]) => ({ time, value }));
  return dropOld(points.sort((a, b) => a.time - b.time));
}
