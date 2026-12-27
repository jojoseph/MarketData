import { describe, expect, it } from "vitest";
import { appendPrice, mergeHistory, type Point } from "./points";

const START = Date.parse("2026-12-27T10:00:00.000Z");
const at = (seconds: number) => new Date(START + seconds * 1000).toISOString();
const sec = (seconds: number) => START / 1000 + seconds;

const expectAscending = (points: Point[]) => {
  for (let i = 1; i < points.length; i++) expect(points[i]!.time).toBeGreaterThan(points[i - 1]!.time);
};

describe("appendPrice", () => {
  it("updates the latest point within a 5-second step and starts a new one after it", () => {
    let points = appendPrice([], at(0), 1);
    points = appendPrice(points, at(0.5), 2);
    points = appendPrice(points, at(4.9), 3);
    expect(points).toEqual([{ time: sec(0), value: 3 }]);
    points = appendPrice(points, at(5), 4);
    expect(points).toEqual([
      { time: sec(0), value: 3 },
      { time: sec(5), value: 4 },
    ]);
  });

  it("ignores prices older than the latest point", () => {
    const points = appendPrice([], at(10), 1);
    expect(appendPrice(points, at(2), 9)).toBe(points);
  });

  it("drops points older than 30 minutes", () => {
    let points: Point[] = [];
    for (let s = 0; s <= 40 * 60; s += 5) points = appendPrice(points, at(s), s);
    expect(points).toHaveLength(360);
    expect(points[0]!.time).toBe(sec(10 * 60 + 5));
  });
});

describe("mergeHistory", () => {
  it("gives unique ascending times when history overlaps live points", () => {
    const history = [0, 5.1, 9.9, 10].map((s) => ({ time: at(s), price: s }));
    const merged = mergeHistory(history, [
      { time: sec(5), value: 50 },
      { time: sec(10), value: 100 },
      { time: sec(15), value: 150 },
    ]);
    expectAscending(merged);
    expect(merged.map((p) => p.value)).toEqual([0, 9.9, 100, 150]);
  });

  it("handles empty history", () => {
    expect(mergeHistory([], [{ time: sec(0), value: 1 }])).toEqual([{ time: sec(0), value: 1 }]);
  });
});
