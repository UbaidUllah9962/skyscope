import { expect, test } from "vitest";
import {
  groupAlerts,
  mostCommonBand,
  normalizeAlerts,
  normalizeTags,
  parseQuery,
  parseView,
  requestBody,
  serializeView,
  viewObjects,
} from "./discovery";
import { parseRows } from "./archive";

// Synthetic alerts for edge cases, never used in the application.
const alert = (object: string, source: string, mjd: unknown, extra = {}) => ({
  "r:diaObjectId": object,
  "r:diaSourceId": source,
  "r:midpointMjdTai": mjd,
  "r:band": "i",
  "r:psfFlux": 5,
  "r:psfFluxErr": 1,
  "r:ra": 10,
  "r:dec": -20,
  ...extra,
});

test("five alerts for three objects give three rows, newest first", () => {
  const { alerts } = normalizeAlerts([
    alert("30", "1", 1),
    alert("10", "2", 5, { "r:band": "g", "r:psfFlux": -7 }),
    alert("10", "3", 2),
    alert("20", "4", 5),
    alert("30", "5", 3),
  ]);
  expect(alerts).toHaveLength(5);
  const objects = groupAlerts(alerts);
  expect(objects.map((o) => [o.objectId, o.alerts])).toEqual([
    ["10", 2],
    ["20", 1],
    ["30", 2],
  ]);
  expect(objects[0].latest).toMatchObject({ band: "g", deltaNjy: -7 });
});
test("counts a repeated alert once", () => {
  const { alerts, skipped } = normalizeAlerts([
    alert("10", "2", 5),
    alert("10", "2", 5),
  ]);
  expect(alerts).toHaveLength(1);
  expect(skipped).toBe(0);
});
test("keeps adjacent long object IDs exact", () => {
  const { alerts } = normalizeAlerts(
    parseRows(
      '[{"r:diaObjectId":313853517401948185,"r:diaSourceId":171413934877179957},{"r:diaObjectId":313853517401948186,"r:diaSourceId":171413934877179958}]',
    ),
  );
  expect(alerts.map((a) => a.objectId)).toEqual([
    "313853517401948185",
    "313853517401948186",
  ]);
});
test("keeps alerts with missing values and never invents them", () => {
  const { alerts } = normalizeAlerts([
    { "r:diaObjectId": "10" },
    alert("20", "2", "soon", {
      "r:band": "k",
      "r:psfFlux": null,
      "r:psfFluxErr": -1,
      "r:ra": 360,
    }),
  ]);
  for (const a of alerts)
    expect(a).toMatchObject({
      mjdTai: null,
      band: null,
      deltaNjy: null,
      errorNjy: null,
      position: null,
    });
  expect(groupAlerts(alerts)).toHaveLength(2);
});
test("an unreadable response is not an empty sample", () => {
  expect(normalizeAlerts([])).toEqual({ alerts: [], skipped: 0 });
  expect(() => normalizeAlerts({})).toThrow();
  expect(() => normalizeAlerts([{ changed: true }])).toThrow();
  expect(
    normalizeAlerts([alert("10", "1", 1), { "r:diaObjectId": "0" }]),
  ).toMatchObject({ skipped: 1 });
});

test("defaults to the latest 50 alerts reported to TNS", () => {
  const { query, problem } = parseQuery({});
  expect(problem).toBeNull();
  expect(requestBody(query)).toMatchObject({ tag: "in_tns", n: "50" });
  expect(requestBody(query)).not.toHaveProperty("startdate");
  expect(requestBody(query)).not.toHaveProperty("stopdate");
});
test("includes the whole last day although Fink excludes its stop date", () => {
  const { query } = parseQuery({
    from: "2026-12-30",
    to: "2026-12-31",
    n: "10",
  });
  expect(requestBody(query)).toMatchObject({
    n: "10",
    startdate: "2026-12-30",
    stopdate: "2027-01-01",
  });
});
test.each([
  { from: "2026-02-30" },
  { to: "yesterday" },
  { from: "2026-12-31", to: "2026-12-30" },
  { tag: "in_tns; drop" },
])("explains an invalid query %j", (params) => {
  expect(parseQuery(params).problem).toBeTruthy();
});
test("ignores blank dates and unsupported sizes", () => {
  expect(parseQuery({ from: "", to: "", n: "5000" })).toEqual({
    query: { tag: "in_tns", n: 50, from: null, to: null },
    problem: null,
  });
});

test("lists only tags the API can query, with the provider's description", () => {
  expect(
    normalizeTags({
      in_tns: { "API support": true, description: " Known in TNS " },
      in_simbad: { "API support": false, description: "x" },
      "bad tag": { "API support": true, description: "x" },
    }),
  ).toEqual([{ name: "in_tns", description: "Known in TNS" }]);
  expect(() => normalizeTags([])).toThrow();
  expect(() => normalizeTags({ a: 1 })).toThrow();
});

test("filters and sorts within the returned objects, unknown values last", () => {
  const objects = groupAlerts(
    normalizeAlerts([
      alert("1", "1", 3, { "r:psfFlux": null }),
      alert("2", "2", 2, { "r:psfFlux": -9 }),
      alert("3", "3", 1, { "r:psfFlux": 4, "r:band": "g" }),
    ]).alerts,
  );
  const ids = (query: string) =>
    viewObjects(objects, parseView(new URLSearchParams(query))).map(
      (o) => o.objectId,
    );
  expect(ids("")).toEqual(["1", "2", "3"]);
  expect(ids("sort=high")).toEqual(["3", "2", "1"]);
  expect(ids("sort=low")).toEqual(["2", "3", "1"]);
  expect(ids("band=g")).toEqual(["3"]);
});
test("local choices are kept in the URL beside the feed query", () => {
  const params = new URLSearchParams("tag=in_tns&n=10&page=3");
  const next = serializeView(params, {
    band: "g",
    sort: "high",
    rank: "r",
    gap: "latest",
    page: 1,
  });
  expect(next).toBe(
    "tag=in_tns&n=10&page=2&band=g&sort=high&rank=r&gap=latest",
  );
  expect(parseView(new URLSearchParams(next))).toEqual({
    band: "g",
    sort: "high",
    rank: "r",
    gap: "latest",
    page: 1,
  });
  expect(
    serializeView(new URLSearchParams(next), {
      band: null,
      sort: "latest",
      rank: null,
      gap: "latest",
      page: 0,
    }),
  ).toBe("tag=in_tns&n=10");
});

test("a ranking starts with the filter most objects were last seen in", () => {
  const { alerts } = normalizeAlerts([
    alert("1", "1", 1, { "r:band": "r" }),
    alert("2", "2", 1, { "r:band": "z" }),
    alert("3", "3", 1, { "r:band": "z" }),
  ]);
  expect(mostCommonBand(groupAlerts(alerts))).toBe("z");
});

test("a ranking compares with an earlier night unless the URL says otherwise", () => {
  const gap = (query: string) => parseView(new URLSearchParams(query)).gap;
  expect(gap("rank=i")).toBe("night");
  expect(gap("rank=i&gap=nonsense")).toBe("night");
  expect(gap("rank=i&gap=latest")).toBe("latest");
  const view = parseView(new URLSearchParams("rank=i"));
  expect(serializeView(new URLSearchParams(), view)).toBe("rank=i");
});
