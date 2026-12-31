import { compare, type Observation, type Point } from "./compare";

// Raise this when a formula changes, so an exported file says which one it used.
export const calculationVersion = 1;
export const assumptions = [
  "Each calculation uses one object and one filter.",
  "Flux is signed difference flux relative to a reference image, in nJy.",
  "Uncertainty estimates assume independent errors. A shared reference image can correlate them.",
  "A standardized change is not proof that the object varies.",
  "Alerts can favor noticeable changes, so these readings may not be a fair sample.",
];

// Both ends are included. Null leaves that side open.
export type Range = { from: number | null; to: number | null };
export const everything: Range = { from: null, to: null };

const valid = (error: number | null): error is number =>
  error !== null && Number.isFinite(error) && error > 0;

export function comparePair(a: Point, b: Point) {
  const { days, change } = compare(a, b);
  const error =
    valid(a.errorNjy) && valid(b.errorNjy)
      ? Math.hypot(a.errorNjy, b.errorNjy)
      : null;
  return {
    days,
    change,
    rate: days > 0 ? change / days : null,
    error,
    standardized: error ? change / error : null,
  };
}

function median(values: number[]) {
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}
const deviation = (values: number[], center: number) =>
  median(values.map((v) => Math.abs(v - center)));

// Expects the rows of one filter in time order.
export function summarize(rows: Observation[]) {
  if (!rows.length) return null;
  const values = rows.map((r) => r.deltaNjy);
  const center = median(values);
  const min = values.reduce((x, v) => Math.min(x, v)),
    max = values.reduce((x, v) => Math.max(x, v));
  const usable = rows.filter((r) => valid(r.errorNjy));
  // Weights relative to the best reading avoid overflow for tiny errors.
  const best = usable.reduce((x, r) => Math.min(x, r.errorNjy!), Infinity);
  let sum = 0,
    total = 0;
  for (const { deltaNjy, errorNjy } of usable) {
    const weight = (best / errorNjy!) ** 2;
    sum += weight * deltaNjy;
    total += weight;
  }
  const times = new Map<number, number>();
  for (const { mjdTai } of rows)
    times.set(mjdTai, (times.get(mjdTai) ?? 0) + 1);
  const several = rows.length > 1;
  return {
    count: rows.length,
    first: rows[0],
    last: rows[rows.length - 1],
    median: center,
    min,
    max,
    range: several ? max - min : null,
    mad: several ? deviation(values, center) : null,
    weighted: usable.length
      ? {
          mean: sum / total,
          used: usable.length,
          excluded: rows.length - usable.length,
        }
      : null,
    missingErrors: rows.length - usable.length,
    // Readings that share their exact time with another one.
    sameTime: [...times.values()].reduce((n, c) => n + (c > 1 ? c : 0), 0),
  };
}

export const outlierMinimum = 10;
// A MAD times 1.4826 matches a standard deviation for normal scatter.
export const madScale = 1.4826;
export const outlierLimits = [3, 4, 5];
export function findOutliers(
  rows: Observation[],
  limit: number,
): { flagged: Observation[]; reason: string | null } {
  if (rows.length < outlierMinimum)
    return {
      flagged: [],
      reason: `This check needs at least ${outlierMinimum} readings.`,
    };
  const values = rows.map((r) => r.deltaNjy);
  const center = median(values);
  const mad = deviation(values, center);
  if (!(mad > 0))
    return {
      flagged: [],
      reason: "At least half of the readings have the same value.",
    };
  return {
    flagged: rows.filter(
      (r) => Math.abs(r.deltaNjy - center) > limit * madScale * mad,
    ),
    reason: null,
  };
}

export function withinRange(rows: Observation[], { from, to }: Range) {
  if (from === null && to === null) return rows;
  return rows.filter(
    ({ mjdTai }) =>
      (from === null || mjdTai >= from) && (to === null || mjdTai <= to),
  );
}

// People choose days, but the range is kept as times because day zero moves if
// Fink later returns an earlier observation.
export function dayRange(from: string, to: string, dayZero: number) {
  const read = (text: string) =>
    text.trim() === ""
      ? null
      : /^-?(\d+\.?\d*|\.\d+)$/.test(text.trim())
        ? dayZero + Number(text)
        : NaN;
  const range = { from: read(from), to: read(to) };
  if (Number.isNaN(range.from) || Number.isNaN(range.to)) return null;
  return range.from !== null && range.to !== null && range.from > range.to
    ? null
    : range;
}
