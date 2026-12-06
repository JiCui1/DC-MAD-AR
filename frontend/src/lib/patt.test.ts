import { describe, expect, it } from "vitest";
import { PATTERN_SIZE, parsePatt } from "./patt";

function block(fill: (row: number, col: number) => number): string {
  const rows: string[] = [];
  for (let r = 0; r < PATTERN_SIZE; r++) {
    rows.push(Array.from({ length: PATTERN_SIZE }, (_, c) => String(fill(r, c))).join(" "));
  }
  return rows.join("\n");
}

describe("parsePatt", () => {
  it("averages the three channels of the first orientation", () => {
    const b = block((r, c) => (r === 0 && c === 0 ? 0 : 255));
    const other = block(() => 9); // later orientations must be ignored
    const text = [b, b, b, other, other, other].join("\n\n");
    const grid = parsePatt(text);
    expect(grid).toHaveLength(16);
    expect(grid[0]?.[0]).toBe(0);
    expect(grid[0]?.[1]).toBe(255);
    expect(grid[15]?.[15]).toBe(255);
  });

  it("rejects truncated files", () => {
    expect(() => parsePatt("1 2 3")).toThrow();
  });
});
