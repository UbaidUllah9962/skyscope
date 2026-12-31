import { finite } from "./archive";
import { bands, type Band } from "./compare";
import { parseObjectId } from "./object-id";
import { gaps, type Gap } from "./ranking";

export type Position = { raDeg: number; decDeg: number };
export type Alert = {
  objectId: string;
  sourceId: string | null;
  position: Position | null;
  mjdTai: number | null;
  band: Band | null;
  deltaNjy: number | null;
  errorNjy: number | null;
};
export type FoundObject = { objectId: string; latest: Alert; alerts: number };
export type Tag = { name: string; description: string };

const readId = (value: unknown) =>
  typeof value === "string" ? parseObjectId(value) : null;
const number = (value: unknown) => (finite(value) ? value : null);

export function readPosition(row: Record<string, unknown>): Position | null {
  const raDeg = number(row["r:ra"]),
    decDeg = number(row["r:dec"]);
  return raDeg !== null &&
    decDeg !== null &&
    raDeg >= 0 &&
    raDeg < 360 &&
    Math.abs(decDeg) <= 90
    ? { raDeg, decDeg }
    : null;
}

const degrees = (value: number) => value.toFixed(5).replace("-", "−");
export const placeName = ({ raDeg, decDeg }: Position) =>
  `RA ${degrees(raDeg)}, Dec ${degrees(decDeg)}`;

export function normalizeAlerts(input: unknown) {
  if (!Array.isArray(input)) throw new Error("Unexpected Fink response");
  const alerts: Alert[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const item of input) {
    const row = (item ?? {}) as Record<string, unknown>;
    const objectId = readId(row["r:diaObjectId"]);
    if (!objectId) {
      skipped++;
      continue;
    }
    const sourceId = readId(row["r:diaSourceId"]);
    if (sourceId && seen.has(sourceId)) continue;
    if (sourceId) seen.add(sourceId);
    const error = number(row["r:psfFluxErr"]);
    alerts.push({
      objectId,
      sourceId,
      position: readPosition(row),
      mjdTai: number(row["r:midpointMjdTai"]),
      band: bands.find((b) => b === row["r:band"]) ?? null,
      deltaNjy: number(row["r:psfFlux"]),
      errorNjy: error !== null && error > 0 ? error : null,
    });
  }
  if (input.length && !alerts.length) throw new Error("No usable alerts");
  return { alerts, skipped };
}

// Newest first. Unknown times go last and equal times are ordered by ID.
export function groupAlerts(alerts: Alert[]): FoundObject[] {
  const groups = new Map<string, FoundObject>();
  const time = (a: Alert) => a.mjdTai ?? -Infinity;
  for (const alert of alerts) {
    const group = groups.get(alert.objectId);
    if (!group)
      groups.set(alert.objectId, {
        objectId: alert.objectId,
        latest: alert,
        alerts: 1,
      });
    else {
      group.alerts++;
      if (time(alert) > time(group.latest)) group.latest = alert;
    }
  }
  return [...groups.values()].sort((a, b) =>
    time(a.latest) === time(b.latest)
      ? a.objectId < b.objectId
        ? -1
        : 1
      : time(b.latest) - time(a.latest),
  );
}

export function normalizeTags(input: unknown): Tag[] {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Unexpected Fink tag dictionary");
  const tags = Object.entries(input).flatMap(([name, value]) =>
    tagName.test(name) && value?.["API support"] === true
      ? [{ name, description: String(value.description ?? "").trim() }]
      : [],
  );
  if (!tags.length) throw new Error("No usable tags");
  return tags;
}

// The feed query is sent to Fink. The view below only changes how the returned
// objects are listed.
const tagName = /^[a-z0-9_]{1,64}$/;
export const defaultTag = "in_tns";
export const sizes = [10, 25, 50];
export type FeedQuery = {
  tag: string;
  n: number;
  from: string | null;
  to: string | null;
};
type RawParams = Record<string, string | string[] | undefined>;

function dayAfter(date: string, days = 1) {
  const time = Date.parse(date + "T00:00:00Z");
  return new Date(time + days * 864e5).toISOString().slice(0, 10);
}
function validDate(date: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !Number.isNaN(Date.parse(date + "T00:00:00Z")) &&
    dayAfter(date, 0) === date
  );
}
export function parseQuery(params: RawParams): {
  query: FeedQuery;
  problem: string | null;
} {
  const text = (name: string) => {
    const value = params[name];
    return (Array.isArray(value) ? value[0] : value)?.trim() || null;
  };
  const tag = text("tag") ?? defaultTag,
    from = text("from"),
    to = text("to");
  const query = {
    tag: tagName.test(tag) ? tag : defaultTag,
    n: sizes.find((n) => String(n) === text("n")) ?? 50,
    from: from && validDate(from) ? from : null,
    to: to && validDate(to) ? to : null,
  };
  const problem = !tagName.test(tag)
    ? "That isn’t a valid feed name. Choose a feed from the list."
    : from !== query.from || to !== query.to
      ? "Enter dates that exist, as year-month-day."
      : from && to && from > to
        ? "The first day must not be after the last day."
        : null;
  return { query, problem };
}
export function requestBody({ tag, n, from, to }: FeedQuery) {
  return {
    tag,
    n: String(n),
    columns:
      "r:diaObjectId,r:diaSourceId,r:midpointMjdTai,r:band,r:psfFlux,r:psfFluxErr,r:ra,r:dec",
    ...(from && { startdate: from }),
    // Fink leaves out the stop date itself, so ask for the day after.
    ...(to && { stopdate: dayAfter(to) }),
  };
}

const labels: Record<string, string> = {
  in_tns: "Reported to TNS",
  snia_in_tns: "Confirmed Type Ia supernovae in TNS",
  early_snia_candidate: "Early Type Ia supernova candidates",
  most_likely_sn: "Supernova candidates",
  sn_near_galaxy_candidate: "Supernova candidates near a galaxy",
  extragalactic_lt20mag_candidate: "Bright, rising extragalactic candidates",
  extragalactic_new_candidate: "New extragalactic candidates",
  hostless_candidate: "Hostless candidates",
  mdwarf_flare: "M dwarf flare candidates",
  faint_trails: "Faint trails",
};
export const feedLabel = (tag: string) =>
  Object.hasOwn(labels, tag) ? labels[tag] : tag;

export const sorts = ["latest", "high", "low"] as const;
export type View = {
  band: Band | null;
  sort: (typeof sorts)[number];
  // The filter to rank changes in, and which earlier reading to compare with.
  rank: Band | null;
  gap: Gap;
  page: number;
};
export function parseView(params: { get(name: string): string | null }): View {
  const page = params.get("page") ?? "";
  return {
    band: bands.find((b) => b === params.get("band")) ?? null,
    sort: sorts.find((s) => s === params.get("sort")) ?? "latest",
    rank: bands.find((b) => b === params.get("rank")) ?? null,
    gap: gaps.find((g) => g === params.get("gap")) ?? "night",
    page: /^[1-9]\d{0,3}$/.test(page) ? Number(page) - 1 : 0,
  };
}
export function serializeView(
  current: URLSearchParams,
  { band, sort, rank, gap, page }: View,
) {
  const params = new URLSearchParams(current);
  const set = (name: string, value: string | null) =>
    value ? params.set(name, value) : params.delete(name);
  set("page", page ? String(page + 1) : null);
  set("band", band);
  set("sort", sort === "latest" ? null : sort);
  set("rank", rank);
  set("gap", rank && gap !== "night" ? gap : null);
  return params.toString();
}
// A starting point for a ranking, before any history is loaded.
export function mostCommonBand(objects: FoundObject[]): Band {
  const count = (band: Band) =>
    objects.filter((o) => o.latest.band === band).length;
  return bands.reduce((best, b) => (count(b) > count(best) ? b : best));
}
export function viewObjects(
  objects: FoundObject[],
  { band, sort }: Pick<View, "band" | "sort">,
) {
  const rows = objects.filter((o) => !band || o.latest.band === band);
  if (sort === "latest") return rows;
  const sign = sort === "high" ? -1 : 1;
  const value = ({ latest: { deltaNjy } }: FoundObject) =>
    deltaNjy === null ? Infinity : sign * deltaNjy;
  return rows.sort((a, b) => {
    const x = value(a),
      y = value(b);
    return x === y ? 0 : x - y;
  });
}
