import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Price } from "./Price";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const settle = () => act(() => vi.advanceTimersByTime(200));

it("flashes on every change, including consecutive ones in the same direction", () => {
  const { rerender } = render(<Price value={100} testId="price" />);
  const price = screen.getByTestId("price");
  expect(price).not.toHaveAttribute("data-flash");

  for (const [value, direction] of [
    [101, "up"],
    [102, "up"],
    [99, "down"],
    [98, "down"],
  ] as const) {
    rerender(<Price value={value} testId="price" />);
    expect(price).toHaveAttribute("data-flash", direction);
    expect(price).toHaveTextContent(value.toFixed(2));
    settle();
    expect(price).not.toHaveAttribute("data-flash");
  }
});

it("does not flash when the price stays the same", () => {
  const { rerender } = render(<Price value={100} testId="price" />);
  rerender(<Price value={100} testId="price" className="x" />);
  expect(screen.getByTestId("price")).not.toHaveAttribute("data-flash");
});
