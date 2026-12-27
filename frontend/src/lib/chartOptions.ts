import { ColorType, type DeepPartial, type ChartOptions, type Time, type UTCTimestamp } from "lightweight-charts";

// Lightweight Charts draws on a canvas, so it cannot read the CSS tokens in globals.css.
export const chartColors = { price: "#209dd7", up: "#27b88f", down: "#f0666a", muted: "#94a1b1" };

const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const clockWithSeconds = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const toDate = (time: Time) => new Date((time as UTCTimestamp) * 1000);

export const baseChartOptions: DeepPartial<ChartOptions> = {
  autoSize: true,
  layout: {
    background: { type: ColorType.Solid, color: "#121820" },
    textColor: chartColors.muted,
    fontFamily: '"Archivo Variable", "Segoe UI", sans-serif',
    fontSize: 11,
  },
  grid: { vertLines: { visible: false }, horzLines: { color: "#1f2731" } },
  rightPriceScale: { borderVisible: false },
  timeScale: {
    borderColor: "#2a333f",
    timeVisible: true,
    secondsVisible: false,
    tickMarkFormatter: (time: Time) => clock.format(toDate(time)),
  },
  localization: { timeFormatter: (time: Time) => clockWithSeconds.format(toDate(time)) },
  // The charts always show their whole time range.
  handleScroll: false,
  handleScale: false,
};
