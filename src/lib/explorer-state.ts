import {
  bands,
  groupPoints,
  latest,
  mostObserved,
  order,
  type Band,
  type Pair,
} from "./compare";
import { parseObjectId } from "./object-id";

// The selection kept in the page URL. A and B are Fink source IDs because the
// local Observation.id is a list position that can change on refresh.
export type SharedState = {
  band: Band | null;
  a: string | null;
  b: string | null;
  images: boolean;
};
type Params = { get(name: string): string | null };

export function parseState(params: Params): SharedState {
  return {
    band: bands.find((b) => b === params.get("band")) ?? null,
    a: parseObjectId(params.get("a") ?? ""),
    b: parseObjectId(params.get("b") ?? ""),
    images: params.get("view") === "images",
  };
}

export function serializeState(band: Band, pair?: Pair, images = false) {
  const params = new URLSearchParams({ band });
  const a = pair?.A.sourceId,
    b = pair?.B?.sourceId;
  if (a && (b || !pair?.B)) {
    params.set("a", a);
    if (b) params.set("b", b);
  }
  if (images) params.set("view", "images");
  return params.toString();
}

export function resolveState(
  groups: ReturnType<typeof groupPoints>,
  { band, a, b }: Omit<SharedState, "images">,
): { band: Band; pair: Pair | null; problem: string | null } {
  const group = groups.find((g) => g.band === band);
  if (band && !group)
    return {
      band: mostObserved(groups).band,
      pair: null,
      problem: `This link uses the ${band} filter, but Fink returned no measurements in it.`,
    };
  const { band: shown, rows } = group ?? mostObserved(groups);
  if (!a && !b) return { band: shown, pair: latest(rows), problem: null };
  const find = (id: string | null) =>
    id ? rows.find((row) => row.sourceId === id) : undefined;
  const first = find(a),
    second = find(b);
  if (first && !b && rows.length === 1)
    return { band: shown, pair: { A: first }, problem: null };
  if (first && second && first !== second)
    return {
      band: shown,
      pair: order(first, second),
      problem: null,
    };
  const missing = [
    a && !first && `Observation A (${a})`,
    b && !second && `Observation B (${b})`,
  ].filter(Boolean);
  return {
    band: shown,
    pair: null,
    problem: missing.length
      ? `${missing.join(" and ")} ${missing.length > 1 ? "are" : "is"} not in the ${shown}-band measurements Fink returned.`
      : "This link doesn’t name two different observations to compare.",
  };
}
