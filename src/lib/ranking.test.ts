import { describe, expect, test } from "vitest";
import { parseRows } from "./archive";
import {
  elapsed,
  historyBody,
  pairPath,
  rankObjects,
  readHistories,
  wantsRanking,
} from "./ranking";

// Synthetic readings for edge cases, never used in the application.
const row = (
  object: string,
  source: string,
  mjd: unknown,
  flux: unknown,
  extra = {},
) => ({
  "r:diaObjectId": object,
  "r:diaSourceId": source,
  "r:midpointMjdTai": mjd,
  "r:band": "i",
  "r:psfFlux": flux,
  "r:psfFluxErr": 3,
  ...extra,
});
const read = (rows: unknown, ids = ["1", "2", "3"]) =>
  readHistories(JSON.stringify(rows), ids);

describe("the request", () => {
  test("asks for every history at once, in one stable order", () => {
    expect(historyBody(["20", "3", "100"])).toMatchObject({
      diaObjectId: "100,20,3",
      "output-format": "json",
    });
    expect(historyBody(["3", "100", "20"])).toEqual(
      historyBody(["20", "3", "100"]),
    );
  });
  test("runs only when the address asks for a known filter", () => {
    expect(wantsRanking({ rank: "i" })).toBe(true);
    expect(wantsRanking({ rank: ["r", "i"] })).toBe(true);
    expect(wantsRanking({ rank: "x" })).toBe(false);
    expect(wantsRanking({})).toBe(false);
  });
});

describe("ranking", () => {
  test("orders by the size of the latest change and keeps its sign", () => {
    const { histories } = read([
      row("1", "11", 10, 100),
      row("1", "12", 11, 90),
      row("2", "21", 10, 5),
      row("2", "22", 13, -45),
      row("3", "31", 10, 0),
      row("3", "32", 11, 20),
    ]);
    const { ranked, excluded } = rankObjects(histories, "i", "latest", 3);
    expect(ranked.map((r) => [r.objectId, r.change, r.days])).toEqual([
      ["2", -50, 3],
      ["3", 20, 1],
      ["1", -10, 1],
    ]);
    expect(ranked[0].error).toBeCloseTo(Math.hypot(3, 3));
    expect(excluded).toBe(0);
  });
  test("finds the latest readings whatever order Fink sends", () => {
    const { histories } = read([
      row("1", "13", 12, 7),
      row("1", "11", 10, 1),
      row("1", "14", 13, 9),
      row("1", "12", 11, 3),
    ]);
    const [{ a, b }] = rankObjects(histories, "i", "latest", 1).ranked;
    expect([a.sourceId, b.sourceId]).toEqual(["13", "14"]);
  });
  test("skips readings that share the latest time", () => {
    const { histories } = read([
      row("1", "11", 10, 1),
      row("1", "12", 11, 50),
      row("1", "13", 11, 60),
    ]);
    const [{ a, b }] = rankObjects(histories, "i", "latest", 1).ranked;
    expect([a.sourceId, b.mjdTai]).toEqual(["11", 11]);
  });
  test("never mixes filters, and counts what it leaves out", () => {
    const { histories } = read([
      row("1", "11", 10, 1),
      row("1", "12", 11, 900, { "r:band": "r" }),
      row("2", "21", 10, 1),
      row("2", "22", 10, 5),
      row("3", "31", 10, 1),
      row("3", "32", 11, 4),
    ]);
    const i = rankObjects(histories, "i", "latest", 4);
    expect(i.ranked.map((r) => r.objectId)).toEqual(["3"]);
    // One reading, one repeated time, and one object with no history at all.
    expect(i.excluded).toBe(3);
    expect(rankObjects(histories, "r", "latest", 4)).toEqual({
      ranked: [],
      excluded: 4,
    });
  });
  test("can compare with an earlier night instead", () => {
    const { histories } = read([
      row("1", "11", 10.1, 100),
      row("1", "12", 11.1, 40),
      row("1", "13", 11.2, 41),
      row("2", "21", 11.1, 5),
      row("2", "22", 11.2, 9),
    ]);
    const latest = rankObjects(histories, "i", "latest", 2);
    expect(latest.ranked.map((r) => [r.objectId, r.change])).toEqual([
      ["2", 4],
      ["1", 1],
    ]);
    const night = rankObjects(histories, "i", "night", 2);
    expect(night.ranked.map((r) => [r.objectId, r.change])).toEqual([
      ["1", -59],
    ]);
    expect(night.excluded).toBe(1);
  });
  test("breaks ties by ID, so the order never jumps", () => {
    const { histories } = read([
      row("2", "21", 1, 0),
      row("2", "22", 2, 5),
      row("1", "11", 1, 0),
      row("1", "12", 2, -5),
    ]);
    expect(
      rankObjects(histories, "i", "latest", 2).ranked.map((r) => r.objectId),
    ).toEqual(["1", "2"]);
  });
  test("shows no combined uncertainty when one is missing", () => {
    const { histories } = read([
      row("1", "11", 1, 0, { "r:psfFluxErr": null }),
      row("1", "12", 2, 5),
    ]);
    const [first] = rankObjects(histories, "i", "latest", 1).ranked;
    expect([first.change, first.error, first.a.errorNjy]).toEqual([
      5,
      null,
      null,
    ]);
  });
});

describe("reading histories", () => {
  test("keeps adjacent long IDs exact", () => {
    const text =
      '[{"r:diaObjectId":313761043604045880,"r:diaSourceId":170063687211548713,"r:midpointMjdTai":1,"r:band":"i","r:psfFlux":1,"r:psfFluxErr":1},' +
      '{"r:diaObjectId":313761043604045881,"r:diaSourceId":170063687211548714,"r:midpointMjdTai":1,"r:band":"i","r:psfFlux":2,"r:psfFluxErr":1}]';
    expect(parseRows(text)).toHaveLength(2);
    const { histories } = readHistories(text, [
      "313761043604045880",
      "313761043604045881",
    ]);
    expect(histories.map((h) => [h.objectId, h.last.sourceId])).toEqual([
      ["313761043604045880", "170063687211548713"],
      ["313761043604045881", "170063687211548714"],
    ]);
  });
  test("ignores objects nobody asked for and counts unusable rows", () => {
    const { histories, skipped } = read(
      [
        row("1", "11", 1, 1),
        row("9", "91", 1, 1),
        row("1", "12", "soon", 1),
        row("1", "13", 2, 1, { "r:band": "?" }),
        null,
      ],
      ["1"],
    );
    expect(histories).toHaveLength(1);
    expect(skipped).toBe(4);
  });
  test("tells an empty answer from an unreadable one", () => {
    expect(read([])).toEqual({ histories: [], skipped: 0 });
    expect(() => read({ status: "error" })).toThrow();
    expect(() => read([{ nonsense: 1 }])).toThrow();
  });
});

test("the link opens the same two readings", () => {
  const { histories } = read([row("1", "11", 1, 0), row("1", "12", 2, 5)]);
  const [first] = rankObjects(histories, "i", "latest", 1).ranked;
  expect(pairPath(first)).toBe("/objects/1?band=i&a=11&b=12");
  expect(pairPath({ ...first, a: { ...first.a, sourceId: null } })).toBe(
    "/objects/1?band=i",
  );
});
test.each([
  [341.004, "341.00 days"],
  [1, "1.00 days"],
  [0.5, "12.0 hours"],
  [1.5 / 24, "1.5 hours"],
  [34 / 1440, "34 minutes"],
  [1 / 1440, "1 minute"],
  [39.4 / 86400, "39 seconds"],
])("%s days reads as %s", (days, text) => {
  expect(elapsed(days)).toBe(text);
});
