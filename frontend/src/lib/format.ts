const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const number = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quantity = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });

const MINUS = "\u2212";

/** Rounds to cents, without ever returning negative zero. */
export function roundCents(value: number): number {
  return Math.round(value * 100) / 100 || 0;
}

function signed(value: number, format: (absolute: number) => string): string {
  const rounded = roundCents(value);
  const sign = rounded > 0 ? "+" : rounded < 0 ? MINUS : "";
  return sign + format(Math.abs(rounded));
}

export const formatMoney = (value: number) => currency.format(roundCents(value));
export const formatPrice = (value: number) => number.format(value);
export const formatQuantity = (value: number) => quantity.format(value);
export const formatSignedMoney = (value: number) => signed(value, (v) => currency.format(v));
export const formatSignedPercent = (value: number) => signed(value, (v) => `${number.format(v)}%`);

export type Tone = "positive" | "negative" | "zero";

export function toneOf(value: number): Tone {
  const rounded = roundCents(value);
  return rounded > 0 ? "positive" : rounded < 0 ? "negative" : "zero";
}

export const toneText: Record<Tone, string> = {
  positive: "text-up",
  negative: "text-down",
  zero: "text-muted",
};
