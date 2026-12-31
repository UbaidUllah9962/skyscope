import { describe, expect, it } from "vitest";
import {
  comparePair,
  dayRange,
  findOutliers,
  summarize,
  withinRange,
} from "./analysis";
import { flux, groupPoints, type Point } from "./compare";

let id = 0;
const point = (
  mjdTai: number,
  deltaNjy: number,
  errorNjy: number | null = 1,
  band: Point["band"] = "i",
): Point => ({ mjdTai, deltaNjy, errorNjy, band, sourceId: String(++id) });
const rowsOf = (...points: Point[]) => groupPoints(points)[0].rows;
const series = (...values: number[]) =>
  rowsOf(...values.map((v, i) => point(i, v)));

describe("comparePair", () => {
  // The two real i-band readings used in the roadmap.
  const [A, B] = rowsOf(
    point(61401.1910549014, 7505.587, 264.6025),
    point(61405.0899960788, 6897.254, 310.97617),
  );
  it.each([
    ["in order", A, B],
    ["reversed", B, A],
  ])("matches the worked example, %s", (_name, first, second) => {
    const result = comparePair(first, second);
    expect(result.days).toBeCloseTo(3.898941, 6);
    expect(result.change).toBeCloseTo(-608.333, 3);
    expect(result.rate).toBeCloseTo(-156.025, 3);
    expect(result.error).toBeCloseTo(408.314, 3);
    expect(result.standardized).toBeCloseTo(-1.49, 2);
  });
  it("gives no rate for equal times", () => {
    const [a, b] = rowsOf(point(1, 5), point(1, 9));
    expect(comparePair(a, b)).toMatchObject({ days: 0, change: 4, rate: null });
  });
  it("needs both uncertainties for an uncertainty estimate", () => {
    const [a, b] = rowsOf(point(1, 5, null), point(2, 9));
    expect(comparePair(a, b)).toMatchObject({
      change: 4,
      rate: 4,
      error: null,
      standardized: null,
    });
  });
  it("refuses to mix filters", () => {
    const [a] = rowsOf(point(1, 5)),
      [b] = rowsOf(point(2, 5, 1, "g"));
    expect(() => comparePair(a, b)).toThrow();
  });
});

describe("summarize", () => {
  it("describes the readings with robust and plain statistics", () => {
    expect(summarize(series(1, 9, 3, -5))).toMatchObject({
      count: 4,
      first: { mjdTai: 0 },
      last: { mjdTai: 3 },
      median: 2,
      min: -5,
      max: 9,
      range: 14,
      mad: 4,
    });
  });
  it("weights by the inverse square of the uncertainty", () => {
    const rows = rowsOf(point(1, 10, 1), point(2, 20, 2), point(3, 99, null));
    const { weighted } = summarize(rows)!;
    expect(weighted).toMatchObject({ used: 2, excluded: 1 });
    expect(weighted!.mean).toBeCloseTo(12, 12);
  });
  it("survives extremely small uncertainties", () => {
    const rows = rowsOf(point(1, 10, 1e-200), point(2, 20, 1e-200));
    expect(summarize(rows)!.weighted!.mean).toBe(15);
  });
  it("makes no claim about scatter from one reading", () => {
    expect(summarize(series(7))).toMatchObject({
      count: 1,
      median: 7,
      range: null,
      mad: null,
    });
  });
  it("has nothing to say about no readings or no uncertainties", () => {
    expect(summarize([])).toBeNull();
    expect(summarize(rowsOf(point(1, 5, null)))!.weighted).toBeNull();
  });
  it("counts missing uncertainties and shared times", () => {
    const rows = rowsOf(
      point(1, 1, null),
      point(1, 2),
      point(1, 3),
      point(2, 4),
    );
    expect(summarize(rows)).toMatchObject({ missingErrors: 1, sameTime: 3 });
  });
  it("does not reorder the rows it is given", () => {
    const rows = series(3, 1, 2);
    summarize(rows);
    expect(rows.map((r) => r.deltaNjy)).toEqual([3, 1, 2]);
  });
});

describe("findOutliers", () => {
  const steady = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  it("flags readings far from the median", () => {
    const rows = series(...steady, 100, -90);
    const { flagged, reason } = findOutliers(rows, 3);
    expect(reason).toBeNull();
    expect(flagged.map((r) => r.deltaNjy)).toEqual([100, -90]);
  });
  it("needs ten readings", () => {
    const result = findOutliers(series(...steady), 3);
    expect(result.flagged).toEqual([]);
    expect(result.reason).toMatch(/10/);
  });
  it("needs some scatter", () => {
    const result = findOutliers(series(5, 5, 5, 5, 5, 5, 5, 5, 5, 50), 3);
    expect(result.flagged).toEqual([]);
    expect(result.reason).toMatch(/same value/);
  });
  it("flags fewer with a wider limit", () => {
    const rows = series(...steady, 15);
    expect(findOutliers(rows, 2).flagged).toHaveLength(1);
    expect(findOutliers(rows, 5).flagged).toHaveLength(0);
  });
});

describe("day range", () => {
  const rows = rowsOf(point(100, 1), point(101.5, 2), point(103, 3));
  it("includes both ends and allows an open side", () => {
    expect(withinRange(rows, { from: 100, to: 101.5 })).toHaveLength(2);
    expect(withinRange(rows, { from: 101, to: null })).toHaveLength(2);
    expect(withinRange(rows, { from: null, to: null })).toBe(rows);
  });
  it("turns typed days into times", () => {
    expect(dayRange("0", "1.5", 100)).toEqual({ from: 100, to: 101.5 });
    expect(dayRange("", "", 100)).toEqual({ from: null, to: null });
    expect(dayRange("5", "2", 100)).toBeNull();
    expect(dayRange("x", "2", 100)).toBeNull();
  });
});

it("keeps small nonzero values legible", () => {
  expect(flux(0.0000123)).toBe("1.23e−5");
  expect(flux(-0.0000123)).toBe("−1.23e−5");
  expect(flux(0)).toBe("0.000");
  expect(flux(0.0005)).toBe("0.001");
});
