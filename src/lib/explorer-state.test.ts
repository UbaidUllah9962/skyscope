import { expect, test } from "vitest";
import { groupPoints, latest, type Band, type Point } from "./compare";
import { parseState, resolveState, serializeState } from "./explorer-state";

// Synthetic observations for selection tests only.
const point = (mjdTai: number, band: Band, sourceId: string | null): Point => ({
  mjdTai,
  band,
  sourceId,
  deltaNjy: mjdTai,
  errorNjy: 1,
});
const groups = groupPoints([
  point(1, "i", "101"),
  point(2, "g", "201"),
  point(3, "i", "102"),
  point(4, "g", "202"),
  point(5, "i", "103"),
]);
const resolve = (query: string) =>
  resolveState(groups, parseState(new URLSearchParams(query)));
const ids = (query: string) => {
  const { pair } = resolve(query);
  return pair && [pair.A.sourceId, pair.B?.sourceId];
};

test("a plain URL opens the most observed filter and its latest pair", () => {
  expect(resolve("")).toMatchObject({ band: "i", problem: null });
  expect(ids("")).toEqual(["102", "103"]);
});
test("a filter without a selection opens its latest pair", () => {
  expect(resolve("band=g")).toMatchObject({ band: "g", problem: null });
  expect(ids("band=g")).toEqual(["201", "202"]);
});
test("restores a shared pair with the earlier observation as A", () => {
  expect(ids("band=i&a=101&b=103")).toEqual(["101", "103"]);
  expect(ids("band=i&a=103&b=101")).toEqual(["101", "103"]);
});
test("names the unavailable observation instead of showing another pair", () => {
  const { band, pair, problem } = resolve("band=i&a=101&b=999");
  expect(band).toBe("i");
  expect(pair).toBeNull();
  expect(problem).toContain("Observation B (999)");
  expect(problem).not.toContain("Observation A");
});
test("does not resolve an observation from another filter", () => {
  expect(resolve("band=i&a=101&b=202").pair).toBeNull();
});
test.each(["band=i&a=101", "band=i&b=101", "band=i&a=101&b=101"])(
  "does not guess the rest of an incomplete selection: %s",
  (query) => {
    expect(resolve(query).pair).toBeNull();
    expect(resolve(query).problem).toBeTruthy();
  },
);
test("explains when the shared filter has no measurements", () => {
  const { pair, problem } = resolve("band=u&a=101&b=102");
  expect(pair).toBeNull();
  expect(problem).toContain("u filter");
});
test("ignores values that are not a filter or a source ID", () => {
  expect(parseState(new URLSearchParams("band=k&a=1e5&b=%3Cb%3E"))).toEqual({
    band: null,
    a: null,
    b: null,
    view: null,
    range: { from: null, to: null },
    forced: false,
  });
});
test("keeps the open view in the URL", () => {
  const view = (query: string) => parseState(new URLSearchParams(query)).view;
  expect(view("view=images")).toBe("images");
  expect(view("view=analysis")).toBe("analysis");
  expect(view("view=other")).toBeNull();
  expect(serializeState("g", undefined, { view: "images" })).toBe(
    "band=g&view=images",
  );
});
test("shares the chosen days only with the analysis", () => {
  const range = { from: 61003.5, to: null };
  const query = serializeState("g", undefined, { view: "analysis", range });
  expect(query).toBe("band=g&view=analysis&from=61003.5");
  expect(parseState(new URLSearchParams(query)).range).toEqual(range);
  expect(serializeState("g", undefined, { view: "images", range })).toBe(
    "band=g&view=images",
  );
});
test("ignores days that are unreadable or reversed", () => {
  const range = (query: string) =>
    parseState(new URLSearchParams("view=analysis&" + query)).range;
  const none = { from: null, to: null };
  expect(range("from=x&to=1e5")).toEqual(none);
  expect(range("from=5&to=2")).toEqual(none);
});
test("restores the only observation in a filter", () => {
  const single = groupPoints([point(1, "z", "301")]);
  const query = serializeState("z", latest(single[0].rows));
  const { pair, problem } = resolveState(
    single,
    parseState(new URLSearchParams(query)),
  );
  expect(problem).toBeNull();
  expect(pair?.A.sourceId).toBe("301");
});
test("serializes a selection that can be restored", () => {
  const rows = groups.find((g) => g.band === "i")!.rows;
  const query = serializeState("i", { A: rows[0], B: rows[2] });
  expect(query).toBe("band=i&a=101&b=103");
  expect(serializeState("g")).toBe("band=g");
});
test("shares only the filter when an observation has no source ID", () => {
  const [{ rows }] = groupPoints([point(1, "r", "401"), point(2, "r", null)]);
  expect(serializeState("r", { A: rows[0], B: rows[1] })).toBe("band=r");
});

test("the forced readings switch is kept in the link", () => {
  const state = (query: string) => parseState(new URLSearchParams(query));
  expect(state("forced=1").forced).toBe(true);
  expect(state("forced=yes").forced).toBe(false);
  expect(state("").forced).toBe(false);
  expect(serializeState("i", undefined, { forced: true })).toBe(
    "band=i&forced=1",
  );
  expect(serializeState("i", undefined, { forced: false })).toBe("band=i");
});
