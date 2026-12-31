import { comparePair } from "./analysis";
import { finite, parseRows } from "./archive";
import { bands, type Band, type Point } from "./compare";
import { objectPath, parseObjectId } from "./object-id";

// Telescopes often take two readings minutes apart. An earlier night is at
// least this many days before, which is longer than any night in Chile.
const nightGap = 0.5;

export const gaps = ["latest", "night"] as const;
export type Gap = (typeof gaps)[number];
// The readings that a ranking needs from one object in one filter.
export type History = {
  objectId: string;
  last: Point;
  // The reading before the last one, by time.
  latest: Point | null;
  // The last reading from an earlier night.
  night: Point | null;
};
export type Ranked = {
  objectId: string;
  a: Point;
  b: Point;
} & ReturnType<typeof comparePair>;

export function wantsRanking(
  params: Record<string, string | string[] | undefined>,
) {
  const rank = [params.rank].flat()[0];
  return bands.some((b) => b === rank);
}

// Sorted, so the same objects share one saved answer in any order.
export const historyBody = (ids: string[]) => ({
  diaObjectId: ids.toSorted().join(","),
  columns:
    "r:diaObjectId,r:diaSourceId,r:midpointMjdTai,r:band,r:psfFlux,r:psfFluxErr",
  "output-format": "json",
});

export function readHistories(text: string, ids: string[]) {
  const input = parseRows(text);
  if (!Array.isArray(input)) throw new Error("Unexpected Fink response");
  const wanted = new Set(ids);
  const groups = new Map<string, { objectId: string; points: Point[] }>();
  let used = 0;
  for (const item of input) {
    const row = (item ?? {}) as Record<string, unknown>;
    const objectId = row["r:diaObjectId"],
      sourceId = row["r:diaSourceId"],
      mjdTai = row["r:midpointMjdTai"],
      deltaNjy = row["r:psfFlux"],
      error = row["r:psfFluxErr"];
    const band = bands.find((b) => b === row["r:band"]);
    if (
      typeof objectId !== "string" ||
      !wanted.has(objectId) ||
      !band ||
      !finite(mjdTai) ||
      !finite(deltaNjy)
    )
      continue;
    used++;
    const key = objectId + band;
    const group = groups.get(key) ?? { objectId, points: [] };
    group.points.push({
      band,
      mjdTai,
      deltaNjy,
      errorNjy: finite(error) && error > 0 ? error : null,
      sourceId: typeof sourceId === "string" ? parseObjectId(sourceId) : null,
    });
    groups.set(key, group);
  }
  if (input.length && !used) throw new Error("No usable rows");
  // Thousands of rows come in, and only these few are kept.
  const histories: History[] = [...groups.values()].map(
    ({ objectId, points }) => {
      points.sort((a, b) => a.mjdTai - b.mjdTai);
      const last = points[points.length - 1];
      const before = (gap: number) =>
        points.findLast(
          (p) => p.mjdTai < last.mjdTai && last.mjdTai - p.mjdTai >= gap,
        ) ?? null;
      return { objectId, last, latest: before(0), night: before(nightGap) };
    },
  );
  return { histories, skipped: input.length - used };
}

// Largest change first, up or down. Every pair stays inside one filter.
export function rankObjects(
  histories: History[],
  band: Band,
  gap: Gap,
  total: number,
): { ranked: Ranked[]; excluded: number } {
  const ranked = histories.flatMap(({ objectId, last: b, [gap]: a }) =>
    b.band === band && a ? [{ objectId, a, b, ...comparePair(a, b) }] : [],
  );
  ranked.sort(
    (x, y) =>
      Math.abs(y.change) - Math.abs(x.change) ||
      (x.objectId < y.objectId ? -1 : 1),
  );
  return { ranked, excluded: total - ranked.length };
}

export function pairPath({
  objectId,
  a,
  b,
}: Pick<Ranked, "objectId" | "a" | "b">) {
  const params = new URLSearchParams({ band: b.band });
  if (a.sourceId && b.sourceId) {
    params.set("a", a.sourceId);
    params.set("b", b.sourceId);
  }
  return objectPath(objectId) + "?" + params;
}

export function elapsed(days: number) {
  if (days >= 1) return days.toFixed(2) + " days";
  if (days * 24 >= 1) return (days * 24).toFixed(1) + " hours";
  const seconds = Math.round(days * 86400);
  const [count, unit] =
    seconds < 60 ? [seconds, "second"] : [Math.round(seconds / 60), "minute"];
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}
