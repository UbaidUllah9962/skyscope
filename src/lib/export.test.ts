import { describe, expect, it } from "vitest";
import { summarize } from "./analysis";
import { groupPoints } from "./compare";
import { toCsv, toJson } from "./export";

const groups = groupPoints([
  {
    mjdTai: 100.1234567891,
    band: "i",
    deltaNjy: -1.5,
    errorNjy: 0.1,
    sourceId: "313761043604045881",
  },
  { mjdTai: 101, band: "g", deltaNjy: 7, errorNjy: null, sourceId: null },
  {
    mjdTai: 102,
    band: "i",
    deltaNjy: 2.123456789,
    errorNjy: 0.2,
    sourceId: "313761043604045883",
  },
  { mjdTai: 103, band: "i", deltaNjy: 4, errorNjy: 0.3, sourceId: "12" },
]);
const [g, i] = groups.map((group) => group.rows);
const pair = { A: i[0], B: i[2] };
const input = {
  objectId: "313761043604045880",
  rows: [...i, ...g].sort((a, b) => a.id - b.id),
  selected: i.slice(0, 2),
  pair,
};

describe("toCsv", () => {
  const lines = toCsv(input).split("\r\n");
  it("uses the documented columns", () => {
    expect(lines[0]).toBe(
      "object_id,source_id,band,mjd_tai,day,psf_flux_njy,psf_flux_err_njy,selection",
    );
    expect(lines).toHaveLength(6);
    expect(lines[5]).toBe("");
  });
  it("keeps every digit and leaves unknown values empty", () => {
    expect(lines[1]).toBe(
      "313761043604045880,313761043604045881,i,100.1234567891,0,-1.5,0.1,selected;A",
    );
    const unknown = lines[2].split(",");
    expect(unknown[1]).toBe("");
    expect(unknown[6]).toBe("");
    expect(unknown[7]).toBe("");
  });
  it("marks a compared reading outside the selection", () => {
    expect(lines[4].endsWith(",B")).toBe(true);
  });
  it("reproduces the summary from its own rows", () => {
    const values = lines
      .filter((l) => /,selected/.test(l))
      .map((l) => Number(l.split(",")[5]));
    const { min, max } = summarize(input.selected)!;
    expect([Math.min(...values), Math.max(...values)]).toEqual([min, max]);
  });
});

it("records how the JSON was made, with IDs as text", () => {
  const data = JSON.parse(
    toJson({
      ...input,
      band: "i",
      source: "https://lsst.fink-portal.org/313761043604045880",
      fetchedAt: "2026-12-31T00:00:00.000Z",
      stale: false,
      skipped: 2,
      range: { from: 100, to: 102 },
      limit: 3,
      excluded: [i[1]],
    }),
  );
  expect(data.object_id).toBe("313761043604045880");
  expect(data.rows[0].source_id).toBe("313761043604045881");
  expect(data.rows[1].psf_flux_err_njy).toBeNull();
  expect(data).toMatchObject({
    calculation_version: 1,
    retrieved_at: "2026-12-31T00:00:00.000Z",
    filter: "i",
    mjd_tai_range: { from: 100, to: 102 },
    exclusions: {
      unusable_rows_skipped: 2,
      outliers: { limit_in_scaled_mad: 3, source_ids: ["313761043604045883"] },
    },
    comparison: { a: "313761043604045881", b: "12" },
    summary: { count: 2 },
  });
  expect(data.assumptions.length).toBeGreaterThan(0);
});
