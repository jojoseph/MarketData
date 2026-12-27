import { describe, expect, it } from "vitest";
import { snapshotPoints } from "@/components/PnlChart";
import { sparklinePath } from "@/components/Sparkline";
import { portfolio, quote } from "@/test/fixtures";
import { formatMoney, formatQuantity, formatSignedMoney, formatSignedPercent, toneOf } from "./format";
import { revalue } from "./portfolio";
import { treemap } from "./treemap";

describe("format", () => {
  it("formats money, quantities and signed values", () => {
    expect(formatMoney(10000)).toBe("$10,000.00");
    expect(formatQuantity(1.23456)).toBe("1.2346");
    expect(formatSignedMoney(5)).toBe("+$5.00");
    expect(formatSignedMoney(-5.5)).toBe("−$5.50");
    expect(formatSignedPercent(-0.001)).toBe("0.00%");
    expect(toneOf(-0.001)).toBe("zero");
  });
});

describe("revalue", () => {
  it("recomputes values, P&L and weights from live prices", () => {
    const live = revalue(portfolio, new Map([["AAPL", quote("AAPL", 120)]]));
    expect(live.positions_value).toBe(2000); // 10 x 120 + 20 x 40
    expect(live.total_value).toBe(10000);
    expect(live.unrealized_pnl).toBe(0); // +200 - 200
    expect(live.unrealized_pnl_percent).toBe(0);
    expect(live.positions[0]).toMatchObject({ unrealized_pnl: 200, unrealized_pnl_percent: 20, weight: 60 });
  });

  it("handles a portfolio without positions", () => {
    const live = revalue({ ...portfolio, positions: [] }, new Map());
    expect(live).toMatchObject({ total_value: 8000, unrealized_pnl: 0, unrealized_pnl_percent: 0 });
  });
});

describe("treemap", () => {
  it("fills the area in proportion to the values, within bounds", () => {
    const values = [500, 300, 120, 60, 20];
    const rects = treemap(values, 400, 200);
    expect(rects).toHaveLength(5);
    rects.forEach((r, i) => {
      expect(r.width * r.height).toBeCloseTo((values[i]! / 1000) * 80000);
      expect(r.x + r.width).toBeLessThanOrEqual(400.001);
      expect(r.y + r.height).toBeLessThanOrEqual(200.001);
    });
  });

  it("returns nothing for an empty portfolio or area", () => {
    expect(treemap([], 400, 200)).toEqual([]);
    expect(treemap([1], 0, 200)).toEqual([]);
  });
});

describe("chart data", () => {
  it("keeps the last snapshot in each second", () => {
    expect(
      snapshotPoints([
        { total_value: 1, recorded_at: "2026-12-27T10:00:00.100Z" },
        { total_value: 2, recorded_at: "2026-12-27T10:00:00.900Z" },
        { total_value: 3, recorded_at: "2026-12-27T10:00:30.000Z" },
      ]).map((p) => p.value),
    ).toEqual([2, 3]);
  });

  it("draws a sparkline through the first and last positions", () => {
    expect(sparklinePath([])).toBe("");
    const path = sparklinePath(Array.from({ length: 360 }, (_, i) => ({ time: i, value: i })));
    expect(path.startsWith("M0.0 22.0")).toBe(true);
    expect(path.endsWith("L100.0 2.0")).toBe(true);
  });
});
