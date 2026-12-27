import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// jsdom has no layout, media queries, canvas or event streams.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
window.matchMedia = ((query: string) => ({
  matches: true,
  media: query,
  addEventListener() {},
  removeEventListener() {},
})) as unknown as typeof window.matchMedia;

vi.mock("lightweight-charts", async (importOriginal) => {
  const series = { setData: vi.fn(), update: vi.fn(), applyOptions: vi.fn(), createPriceLine: vi.fn() };
  return {
    ...(await importOriginal<typeof import("lightweight-charts")>()),
    createChart: vi.fn(() => ({
      addSeries: () => series,
      timeScale: () => ({ fitContent: vi.fn(), subscribeSizeChange: vi.fn() }),
      remove: vi.fn(),
    })),
  };
});
