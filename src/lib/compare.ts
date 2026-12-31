export const bands = ["u", "g", "r", "i", "z", "y"] as const;
export type Band = (typeof bands)[number];
export type Point = {
  mjdTai: number;
  band: Band;
  deltaNjy: number;
  errorNjy: number | null;
  sourceId: string | null;
};
export type Observation = Point & { id: number; day: number };
export type Slot = "A" | "B";
export type Pair = { A: Observation; B?: Observation };

export function groupPoints(points: Point[]) {
  const groups = new Map<Band, Observation[]>();
  points.forEach((p, id) => {
    const group = groups.get(p.band) ?? [];
    group.push({ ...p, id, day: p.mjdTai - points[0].mjdTai });
    groups.set(p.band, group);
  });
  return bands.flatMap((band) => {
    const rows = groups.get(band);
    return rows ? [{ band, rows }] : [];
  });
}
export function mostObserved(groups: ReturnType<typeof groupPoints>) {
  return groups.reduce((best, g) =>
    g.rows.length > best.rows.length ? g : best,
  );
}
export function latest(rows: Observation[]): Pair {
  return {
    A: rows.at(-2) ?? rows[0],
    B: rows.length > 1 ? rows.at(-1) : undefined,
  };
}
// Points are sorted by time, so the lower list position is never later.
export function order(a: Observation, b: Observation): Pair {
  return a.id < b.id ? { A: a, B: b } : { A: b, B: a };
}
export function select(
  pair: Pair,
  slot: Slot,
  point: Observation,
): Pair | null {
  const other = slot === "A" ? pair.B : pair.A;
  if (!other || other.id === point.id) return null;
  return order(point, other);
}
export function compare(a: Point, b: Point) {
  if (a.band !== b.band)
    throw new Error("Select observations in the same filter");
  const [first, last] = a.mjdTai <= b.mjdTai ? [a, b] : [b, a];
  return {
    days: last.mjdTai - first.mjdTai,
    change: last.deltaNjy - first.deltaNjy,
  };
}
const number = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 3,
  minimumFractionDigits: 3,
});
// Three decimals, unless that would show a real value as zero.
export const flux = (value: number) =>
  (value !== 0 && Math.abs(value) < 0.0005
    ? value.toExponential(2)
    : number.format(value)
  ).replaceAll("-", "−");
export const uncertainty = (value: number | null) =>
  value === null ? "Uncertainty unavailable" : "±" + flux(value);
export const day = (value: number) => value.toFixed(2);
export const time = (value: number) => value.toFixed(6);
