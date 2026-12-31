import { describe, expect, it } from "vitest";
import {
  fitView,
  mapPath,
  near,
  panned,
  parseMap,
  readRegion,
  regionBody,
  roundPosition,
  separationArcsec,
} from "./sky";

const at = (raDeg: number, decDeg: number) => ({ raDeg, decDeg });

describe("separationArcsec", () => {
  it("measures declination differences directly", () => {
    expect(separationArcsec(at(10, 0), at(10, 1))).toBeCloseTo(3600, 6);
  });
  it("shrinks right ascension differences away from the equator", () => {
    expect(separationArcsec(at(10, 60), at(10.01, 60))).toBeCloseTo(18, 3);
  });
  it("crosses RA 0° the short way", () => {
    expect(separationArcsec(at(359.999, 0), at(0.001, 0))).toBeCloseTo(7.2, 6);
  });
  it("treats every right ascension at a pole as the same place", () => {
    expect(separationArcsec(at(0, 90), at(180, 90))).toBeCloseTo(0, 6);
  });
  it("handles opposite points", () => {
    expect(separationArcsec(at(0, 0), at(180, 0))).toBeCloseTo(648000, 3);
  });
});

describe("parseMap", () => {
  it("starts without a search when nothing is asked for", () => {
    expect(parseMap({})).toEqual({ kind: "start" });
  });
  it("reads a region", () => {
    expect(
      parseMap({ ra: "8.986275", dec: "-42.709834", radiusArcsec: "5" }),
    ).toEqual({
      kind: "region",
      region: { raDeg: 8.986275, decDeg: -42.709834, radiusArcsec: 5 },
    });
  });
  it("uses 60 arcseconds unless told otherwise", () => {
    expect(parseMap({ ra: "0", dec: "+90" })).toMatchObject({
      region: { raDeg: 0, decDeg: 90, radiusArcsec: 60 },
    });
  });
  it.each([
    [{ ra: "360", dec: "0" }, /right ascension/i],
    [{ ra: "-1", dec: "0" }, /right ascension/i],
    [{ ra: "", dec: "0" }, /right ascension/i],
    [{ ra: "0x10", dec: "0" }, /right ascension/i],
    [{ ra: "10", dec: "90.1" }, /declination/i],
    [{ ra: "10" }, /declination/i],
    [{ ra: "10", dec: "0", radiusArcsec: "0" }, /radius/i],
    [{ ra: "10", dec: "0", radiusArcsec: "601" }, /radius/i],
    [{ ra: "10", dec: "0", radiusArcsec: "1e2" }, /radius/i],
  ])("rejects %j", (params, message) => {
    const result = parseMap(params);
    expect(result.kind).toBe("problem");
    expect(result).toHaveProperty("problem", expect.stringMatching(message));
  });
  it("accepts the minus sign shown on the page", () => {
    expect(parseMap({ ra: "1", dec: "−42.5" })).toMatchObject({
      region: { decDeg: -42.5 },
    });
  });
  it("reads a Discover query", () => {
    expect(
      parseMap({ tag: "in_tns", n: "10", from: "2026-01-02" }),
    ).toMatchObject({
      kind: "feed",
      query: { tag: "in_tns", n: 10, from: "2026-01-02", to: null },
    });
  });
  it("reports a bad Discover query", () => {
    expect(parseMap({ tag: "in_tns", from: "2026-02-30" }).kind).toBe(
      "problem",
    );
  });
  it("centers on an object given alone and keeps its ID as text", () => {
    expect(parseMap({ object: "313761043604045881" })).toEqual({
      kind: "object",
      objectId: "313761043604045881",
    });
    expect(parseMap({ object: "12x" }).kind).toBe("problem");
  });
  it("treats an object next to a region as a selection", () => {
    expect(parseMap({ ra: "1", dec: "1", object: "12" }).kind).toBe("region");
  });
});

describe("mapPath", () => {
  it("round trips a region", () => {
    const region = { raDeg: 1e-7, decDeg: -42.709834, radiusArcsec: 5 };
    const url = new URL("http://x" + mapPath({ region }));
    const params = Object.fromEntries(url.searchParams);
    expect(url.pathname).toBe("/map");
    expect(parseMap(params)).toEqual({ kind: "region", region });
  });
  it("carries a Discover query and a selected object", () => {
    expect(
      mapPath({
        query: { tag: "in_tns", n: 50, from: null, to: "2026-01-02" },
        objectId: "12",
      }),
    ).toBe("/map?tag=in_tns&n=50&to=2026-01-02&object=12");
  });
  it("links to an object alone", () => {
    expect(mapPath({ objectId: "12" })).toBe("/map?object=12");
  });
});

describe("roundPosition", () => {
  it("wraps a right ascension that rounds up to 360", () => {
    expect(roundPosition(at(359.99999999, 1.23456789))).toEqual(
      at(0, 1.234568),
    );
  });
  it("brings a negative right ascension into range", () => {
    expect(roundPosition(at(-1, 0))).toEqual(at(359, 0));
  });
});

describe("regionBody", () => {
  it("sends the exact radius and no row limit", () => {
    const body = regionBody({ raDeg: 1e-7, decDeg: -42.5, radiusArcsec: 5 });
    expect(body).toMatchObject({ ra: "0.0000001", dec: "-42.5", radius: "5" });
    expect(body).not.toHaveProperty("n");
  });
});

const row = (id: string, ra: number | null, dec: number | null, mjd = 61000) =>
  `{"r:diaObjectId":${id},"r:diaSourceId":${id},"r:midpointMjdTai":${mjd},"r:band":"r","r:psfFlux":5,"r:psfFluxErr":1,"r:ra":${ra},"r:dec":${dec}}`;

describe("readRegion", () => {
  const region = { raDeg: 0, decDeg: 0, radiusArcsec: 60 };
  it("lists the nearest object first and keeps every ID digit", () => {
    const { objects } = readRegion(
      `[${row("313761043604045881", 0.01, 0)},${row("313761043604045883", 359.999, 0)}]`,
      region,
    );
    expect(objects.map((o) => o.latest.objectId)).toEqual([
      "313761043604045883",
      "313761043604045881",
    ]);
    expect(objects[0].separationArcsec).toBeCloseTo(3.6, 6);
  });
  it("keeps objects without a position, last", () => {
    const { objects } = readRegion(
      `[${row("11", null, null)},${row("12", 0, 0)}]`,
      region,
    );
    expect(objects.map((o) => o.separationArcsec)).toEqual([0, null]);
  });
  it("accepts empty sky but not unreadable rows", () => {
    expect(readRegion("[]", region).objects).toEqual([]);
    expect(() => readRegion('[{"x":1}]', region)).toThrow();
  });
});

describe("fitView", () => {
  it("covers points on both sides of RA 0°", () => {
    const view = fitView([at(359, 0), at(1, 0)])!;
    expect(separationArcsec(view, at(0, 0))).toBeCloseTo(0, 3);
    expect(view.fovDeg).toBeGreaterThan(2);
    expect(view.fovDeg).toBeLessThan(4);
  });
  it("keeps a usable field for one point and a limit for the whole sky", () => {
    expect(fitView([at(10, 20)])!.fovDeg).toBeGreaterThan(0.01);
    expect(fitView([at(0, 0), at(180, 0)])!.fovDeg).toBeLessThanOrEqual(180);
  });
  it("has nothing to fit without positions", () => {
    expect(fitView([])).toBeNull();
  });
});

describe("near", () => {
  it("finds every object at one spot, nearest first", () => {
    const items = [at(10.001, 0), at(10, 0), at(11, 0)].map((position, id) => ({
      id,
      latest: { position },
    }));
    expect(near(items, at(10, 0), 5).map((i) => i.id)).toEqual([1, 0]);
  });
  it("ignores objects without a position", () => {
    expect(near([{ latest: { position: null } }], at(0, 0), 5)).toEqual([]);
  });
});

describe("panned", () => {
  it("moves east when going left, because the sky is seen from inside", () => {
    expect(panned(at(10, 0), -1, 0)).toEqual(at(11, 0));
    expect(panned(at(0, 0), 1, 0)).toEqual(at(359, 0));
  });
  it("covers the same distance away from the equator", () => {
    const from = at(10, 60);
    expect(separationArcsec(from, panned(from, 0.1, 0)) / 360).toBeCloseTo(
      1,
      3,
    );
  });
  it("stops at the poles", () => {
    expect(panned(at(10, 89.9), 0, 1)).toEqual(at(10, 90));
  });
});
