// AR.js / ARToolKit pattern (.patt) helpers.
//
// A .patt file holds 4 orientations × 3 colour channels × 16 rows × 16 values.
// The first orientation is the upright marker image. A printed marker is that
// 16×16 image surrounded by a thick black border: with AR.js's default
// patternRatio of 0.5 the inner image spans half the marker's width.

import { useQuery } from "@tanstack/react-query";

export const PATTERN_SIZE = 16;
export const PATTERN_RATIO = 0.5;

/** A 16×16 grid of grayscale values (0 = black, 255 = white), row-major. */
export type PatternGrid = number[][];

export function parsePatt(text: string): PatternGrid {
  const values = text
    .split(/\s+/)
    .filter(Boolean)
    .map((v) => Number.parseInt(v, 10));
  const perChannel = PATTERN_SIZE * PATTERN_SIZE;
  if (values.length < perChannel * 3 || values.some((v) => Number.isNaN(v))) {
    throw new Error("Invalid .patt file");
  }
  const grid: PatternGrid = [];
  for (let row = 0; row < PATTERN_SIZE; row++) {
    const line: number[] = [];
    for (let col = 0; col < PATTERN_SIZE; col++) {
      const i = row * PATTERN_SIZE + col;
      const sum =
        (values[i] ?? 0) + (values[perChannel + i] ?? 0) + (values[2 * perChannel + i] ?? 0);
      line.push(Math.round(sum / 3));
    }
    grid.push(line);
  }
  return grid;
}

/** Fetches and parses a pattern (cached forever; the files are static). */
export function usePattern(url: string | undefined) {
  return useQuery({
    queryKey: ["pattern", url],
    enabled: Boolean(url),
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: async ({ signal }) => {
      const res = await fetch(url as string, { signal });
      if (!res.ok) throw new Error(`Failed to load marker pattern (${res.status})`);
      return parsePatt(await res.text());
    },
  });
}

/**
 * Draws a full marker (black border + pattern) filling a size×size square.
 * `margin` adds a white quiet zone around it (needed for reliable detection when printed).
 */
export function drawMarker(
  ctx: CanvasRenderingContext2D,
  grid: PatternGrid,
  size: number,
  margin = 0,
): void {
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size + margin * 2, size + margin * 2);
  ctx.fillStyle = "#000";
  ctx.fillRect(margin, margin, size, size);
  const inner = size * PATTERN_RATIO;
  const offset = margin + (size - inner) / 2;
  const cell = inner / PATTERN_SIZE;
  grid.forEach((row, y) => {
    row.forEach((v, x) => {
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      // Overlap by a hair to avoid anti-aliasing seams between cells.
      ctx.fillRect(offset + x * cell, offset + y * cell, cell + 0.5, cell + 0.5);
    });
  });
}

/** Renders a marker to a new canvas. */
export function markerCanvas(grid: PatternGrid, size: number, margin = 0): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size + margin * 2;
  const ctx = canvas.getContext("2d");
  if (ctx) drawMarker(ctx, grid, size, margin);
  return canvas;
}
