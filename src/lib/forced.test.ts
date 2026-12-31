import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/forced/[objectId]/route";
import { fink } from "./archive";
import { axes } from "./axes";
import { groupPoints } from "./compare";
import {
  forcedBody,
  forcedCsv,
  forcedInBand,
  readForced,
  weakLimit,
} from "./forced";

// Synthetic readings for edge cases, never used in the application.
const row = (id: string, mjd: unknown, flux: unknown, extra = {}) => ({
  "r:diaForcedSourceId": id,
  "r:midpointMjdTai": mjd,
  "r:band": "i",
  "r:psfFlux": flux,
  "r:psfFluxErr": 2,
  ...extra,
});
const read = (rows: unknown) => readForced(JSON.stringify(rows));
const alerts = groupPoints([
  { band: "i", mjdTai: 100, deltaNjy: 50, errorNjy: 1, sourceId: "7" },
  { band: "r", mjdTai: 101, deltaNjy: 9, errorNjy: 1, sourceId: "8" },
  { band: "i", mjdTai: 102, deltaNjy: 60, errorNjy: 1, sourceId: "9" },
]);
const inBand = (rows: unknown) =>
  forcedInBand(read(rows).readings, "i", alerts[1].rows, 100);

describe("readForced", () => {
  it("asks for one object with a fixed list of fields", () => {
    expect(forcedBody("12")).toMatchObject({
      diaObjectId: "12",
      "output-format": "json",
    });
    expect(forcedBody("12").columns).toContain("r:timeWithdrawnMjdTai");
  });
  it("sorts by time and keeps negative values and missing uncertainties", () => {
    const { readings } = read([
      row("2", 102, -5, { "r:psfFluxErr": 0 }),
      row("1", 101, 0),
    ]);
    expect(readings.map((r) => [r.mjdTai, r.deltaNjy, r.errorNjy])).toEqual([
      [101, 0, 2],
      [102, -5, null],
    ]);
  });
  it("leaves out withdrawn readings and counts them apart from bad rows", () => {
    const { readings, skipped, withdrawn } = read([
      row("1", 101, 1),
      row("2", 102, 1, { "r:timeWithdrawnMjdTai": 103 }),
      row("3", null, 1),
      row("4", 104, 1, { "r:band": "?" }),
      null,
    ]);
    expect([readings.length, skipped, withdrawn]).toEqual([1, 3, 1]);
  });
  it("counts a repeated reading once", () => {
    expect(read([row("1", 101, 1), row("1", 101, 1)]).readings).toHaveLength(1);
  });
  it("keeps adjacent long IDs exact", () => {
    const text = [57, 58]
      .map(
        (n) =>
          `{"r:diaForcedSourceId":1714138722436382${n},"r:midpointMjdTai":1,"r:band":"i","r:psfFlux":1,"r:psfFluxErr":1}`,
      )
      .join();
    expect(readForced(`[${text}]`).readings.map((r) => r.forcedId)).toEqual([
      "171413872243638257",
      "171413872243638258",
    ]);
  });
  it("tells no readings from an unreadable answer", () => {
    expect(read([])).toEqual({ readings: [], skipped: 0, withdrawn: 0 });
    expect(read([row("1", 1, 1, { "r:timeWithdrawnMjdTai": 2 })])).toEqual({
      readings: [],
      skipped: 0,
      withdrawn: 1,
    });
    expect(() => read({ status: "error" })).toThrow();
    expect(() => read([{ nonsense: 1 }])).toThrow();
  });
});

describe("beside the alert readings", () => {
  it("finds the alert from the same moment and filter", () => {
    const rows = inBand([
      row("1", 100, 48),
      row("2", 101, 3),
      row("3", 102, 61),
      row("4", 102, 5, { "r:band": "r" }),
    ]);
    expect(rows.map((r) => [r.day, r.alert?.deltaNjy ?? null])).toEqual([
      [0, 50],
      [1, null],
      [2, 60],
    ]);
  });
  it("counts days from the first alert, even before it", () => {
    expect(inBand([row("1", 98, 1)])[0].day).toBe(-2);
  });
  it("calls a reading weak only when it has an uncertainty", () => {
    const rows = inBand([
      row("1", 98, 2 * weakLimit),
      row("2", 99, -2 * weakLimit + 0.1),
      row("3", 100, 0.1, { "r:psfFluxErr": null }),
    ]);
    expect(rows.map((r) => r.weak)).toEqual([false, true, false]);
  });
  it("widens the chart to fit, and only then", () => {
    const [, { rows }] = alerts;
    const alone = axes(rows, false, false);
    expect(axes(rows, false, false, [])).toEqual(alone);
    const both = axes(
      rows,
      false,
      false,
      inBand([row("1", 90, -500), row("2", 110, 5)]),
    );
    expect(both.x[0]).toBeLessThan(-10);
    expect(both.x[1]).toBeGreaterThan(10);
    expect(both.y[0]).toBeLessThan(-500);
  });
});

it("exports every filter with exact IDs and the matching alert", () => {
  const { readings } = read([
    row("11", 100, 48.25),
    row("12", 101, 3, { "r:psfFluxErr": null }),
    row("13", 101, 5, { "r:band": "r" }),
  ]);
  expect(forcedCsv("313761043604045880", readings, alerts, 100)).toBe(
    [
      "object_id,forced_source_id,band,mjd_tai,day,forced_psf_flux_njy,forced_psf_flux_err_njy,alert_source_id",
      "313761043604045880,11,i,100,0,48.25,2,7",
      "313761043604045880,13,r,101,1,5,2,8",
      "313761043604045880,12,i,101,1,3,,",
      "",
    ].join("\r\n"),
  );
});

describe("GET /api/forced/[objectId]", () => {
  const http = vi.fn();
  const get = (objectId: string) =>
    GET(new Request("http://x/api/forced/" + objectId), {
      params: Promise.resolve({ objectId }),
    });
  beforeEach(() => {
    vi.stubGlobal("fetch", http);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    fink.cooldown = 0;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    http.mockReset();
  });
  it("returns the readings with their retrieval time", async () => {
    http.mockResolvedValueOnce(Response.json([row("1", 101, 1)]));
    const response = await get("201");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const data = await response.json();
    expect(data.readings).toHaveLength(1);
    expect(Date.parse(data.fetchedAt)).not.toBeNaN();
  });
  it("refuses a bad ID without asking Fink", async () => {
    expect((await get("2x")).status).toBe(400);
    expect(http).not.toHaveBeenCalled();
  });
  it("passes on when to try again", async () => {
    http.mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { "Retry-After": "40" } }),
    );
    const response = await get("202");
    expect(response.status).toBe(503);
    expect(Number(response.headers.get("Retry-After"))).toBeGreaterThan(30);
  });
  it("reports an unreadable answer as an error, not as no readings", async () => {
    http.mockResolvedValueOnce(new Response("<html>Sorry</html>"));
    expect((await get("203")).status).toBe(502);
  });
});
