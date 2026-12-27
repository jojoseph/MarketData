export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Longest-to-shortest side ratio of the least square tile when `values` fill a strip of length `side`. */
function worstRatio(values: number[], side: number): number {
  const sum = values.reduce((a, b) => a + b, 0);
  const thickness = sum / side;
  return Math.max(...values.map((v) => Math.max(thickness / (v / thickness), v / thickness / thickness)));
}

/**
 * Squarified treemap. `values` must be positive and sorted from largest to
 * smallest; rectangles come back in the same order and fill width x height.
 */
export function treemap(values: number[], width: number, height: number): Rect[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (total <= 0 || width <= 0 || height <= 0) return [];

  const rects: Rect[] = [];
  let areas = values.map((v) => (v / total) * width * height);
  let free: Rect = { x: 0, y: 0, width, height };

  while (areas.length > 0) {
    const side = Math.min(free.width, free.height);
    let count = 1;
    while (
      count < areas.length &&
      worstRatio(areas.slice(0, count + 1), side) <= worstRatio(areas.slice(0, count), side)
    ) {
      count++;
    }
    const strip = areas.slice(0, count);
    const thickness = strip.reduce((a, b) => a + b, 0) / side;
    const vertical = free.width >= free.height; // the strip stands along the left edge
    let offset = 0;
    for (const area of strip) {
      const length = area / thickness;
      rects.push(
        vertical
          ? { x: free.x, y: free.y + offset, width: thickness, height: length }
          : { x: free.x + offset, y: free.y, width: length, height: thickness },
      );
      offset += length;
    }
    free = vertical
      ? { ...free, x: free.x + thickness, width: free.width - thickness }
      : { ...free, y: free.y + thickness, height: free.height - thickness };
    areas = areas.slice(count);
  }
  return rects;
}
