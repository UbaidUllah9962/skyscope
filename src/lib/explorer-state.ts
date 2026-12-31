import { everything, type Range } from "./analysis";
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
export type View = "images" | "analysis" | null;
export type SharedState = {
  band: Band | null;
  a: string | null;
  b: string | null;
  view: View;
  range: Range;
  forced: boolean;
};
type Params = { get(name: string): string | null };

function parseRange(params: Params): Range {
  const read = (name: string) => {
    const text = params.get(name) ?? "";
    return /^\d{1,6}(\.\d{1,12})?$/.test(text) ? Number(text) : null;
  };
  const from = read("from"),
    to = read("to");
  return from !== null && to !== null && from > to ? everything : { from, to };
}

export function parseState(params: Params): SharedState {
  const view = params.get("view");
  return {
    band: bands.find((b) => b === params.get("band")) ?? null,
    a: parseObjectId(params.get("a") ?? ""),
    b: parseObjectId(params.get("b") ?? ""),
    view: view === "images" || view === "analysis" ? view : null,
    range: view === "analysis" ? parseRange(params) : everything,
    forced: params.get("forced") === "1",
  };
}

export function serializeState(
  band: Band,
  pair?: Pair,
  {
    view = null,
    range = everything,
    forced = false,
  }: Partial<SharedState> = {},
) {
  const params = new URLSearchParams({ band });
  const a = pair?.A.sourceId,
    b = pair?.B?.sourceId;
  if (a && (b || !pair?.B)) {
    params.set("a", a);
    if (b) params.set("b", b);
  }
  if (view) params.set("view", view);
  if (view === "analysis") {
    if (range.from !== null) params.set("from", String(range.from));
    if (range.to !== null) params.set("to", String(range.to));
  }
  if (forced) params.set("forced", "1");
  return params.toString();
}

export function resolveState(
  groups: ReturnType<typeof groupPoints>,
  { band, a, b }: Pick<SharedState, "band" | "a" | "b">,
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
