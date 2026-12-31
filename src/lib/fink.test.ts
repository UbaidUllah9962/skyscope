import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createLoader, exampleId, normalize } from "./fink";
import {
  compare,
  groupPoints,
  latest,
  mostObserved,
  select,
  uncertainty,
} from "./compare";
import { axes } from "./axes";

// Synthetic input for edge cases, never used in the application.
const row = (t: number, f: number | null, e?: number, band = "i") => ({
  "r:midpointMjdTai": t,
  "r:band": band,
  "r:psfFlux": f,
  "r:psfFluxErr": e,
});
const http = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", http);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  http.mockReset();
});
test("keeps zero and negative values and sorts by time", () => {
  const { points, skipped } = normalize([
    row(3, 0, 0),
    row(1, -10, 2),
    row(2, null, 1),
  ]);
  expect(points.map((p) => p.deltaNjy)).toEqual([-10, 0]);
  expect(points[1].errorNjy).toBeNull();
  expect(skipped).toBe(1);
});
test("distinguishes an empty list from unexpected data", () => {
  expect(normalize([]).points).toEqual([]);
  expect(() => normalize({})).toThrow();
  expect(() => normalize([{ changedSchema: true }])).toThrow();
});
test("rejects invalid rows but keeps missing or invalid error as unknown", () => {
  const { points, skipped } = normalize([
    null,
    {},
    row(NaN, 3),
    row(1, Infinity),
    row(1, 4, 1, "k"),
    row(2, 1),
    row(2, 1, NaN),
    row(2, 1, -4),
  ]);
  expect(skipped).toBe(5);
  expect(points.map((p) => uncertainty(p.errorNjy))).toEqual(
    Array(3).fill("Uncertainty unavailable"),
  );
});
test("one valid observation and all-zero axes", () => {
  const [{ rows }] = groupPoints(normalize([row(1, 0)]).points);
  expect(latest(rows).B).toBeUndefined();
  const { x, y } = axes(rows, false, false);
  expect(x).toEqual([-0.5, 0.5]);
  expect(y[0]).toBeLessThan(0);
  expect(y[1]).toBeGreaterThan(0);
});
test("preserves equal times, orders by local ID, and rejects duplicate selections", () => {
  const [{ rows }] = groupPoints(
    normalize([row(1, 4), row(1, 4), row(1, 9)]).points,
  );
  const pair = latest(rows);
  expect(select(pair, "A", rows[2])).toBeNull();
  expect(select(pair, "B", rows[0])).toEqual({ A: rows[0], B: rows[1] });
  expect(compare(rows[0], rows[1])).toEqual({ days: 0, change: 0 });
});
test("band order breaks ties and elapsed days are relative to the full result", () => {
  const groups = groupPoints(
    normalize([row(1, 4), row(3, 5, 1, "g"), row(4, 5), row(6, 6, 2, "g")])
      .points,
  );
  expect(mostObserved(groups).band).toBe("g");
  expect(groups[0].rows.map((p) => p.day)).toEqual([2, 5]);
  expect(() => compare(groups[0].rows[0], groups[1].rows[0])).toThrow();
});
test("worked i-band observations from the supplied guide, including reversed input", () => {
  const points = normalize([
    row(61401.1910549014, 7505.587, 264.6025),
    row(61405.0899960788, 6897.254, 310.97617),
  ]).points;
  const result = compare(points[1], points[0]);
  expect(result.change).toBeCloseTo(-608.333, 5);
  expect(result.days).toBeCloseTo(3.899, 3);
});
test("keeps bounds wide enough for all error bars", () => {
  const [{ rows }] = groupPoints(
    normalize([row(1, -3, 2), row(3, 5, 10)]).points,
  );
  const { y } = axes(rows, true, true);
  expect(y[0]).toBeLessThan(-5);
  expect(y[1]).toBeGreaterThan(15);
});
test.each(["{}", "[{}]", "not json"])(
  "invalid data %s is not an empty result",
  async (body) => {
    http.mockResolvedValue(new Response(body));
    expect(await createLoader()()).toMatchObject({ error: "invalid" });
  },
);
test("timeout", async () => {
  http.mockRejectedValue(new DOMException("Timeout", "TimeoutError"));
  expect(await createLoader()()).toMatchObject({ error: "unavailable" });
});
test("503 errors are not cached as an empty result", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const load = createLoader();
  http
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json([]));
  expect(await load()).toMatchObject({ error: "unavailable" });
  vi.setSystemTime(30000);
  expect(await load()).toMatchObject({ points: [] });
  expect(http).toHaveBeenCalledTimes(2);
});
test.each(["42", new Date(42000).toUTCString()])(
  "honors Retry-After %s",
  async (value) => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const load = createLoader();
    http
      .mockResolvedValueOnce(
        new Response(null, { status: 429, headers: { "Retry-After": value } }),
      )
      .mockResolvedValueOnce(Response.json([]));
    expect(await load()).toEqual({ error: "unavailable", retryAt: 42000 });
    vi.setSystemTime(41000);
    await load();
    expect(http).toHaveBeenCalledTimes(1);
    vi.setSystemTime(42000);
    expect(await load()).toMatchObject({ points: [] });
  },
);
test("coalesces the fixed server query and preserves the retrieval timestamp for 15 minutes", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(1000);
  const load = createLoader();
  http.mockImplementation(() => Promise.resolve(Response.json([row(1, 2)])));
  const [a, b] = await Promise.all([load(), load()]);
  expect(a).toEqual(b);
  expect(JSON.parse(http.mock.calls[0][1].body)).toEqual({
    diaObjectId: exampleId,
    columns: "r:midpointMjdTai,r:band,r:psfFlux,r:psfFluxErr",
    "output-format": "json",
  });
  vi.setSystemTime(900000);
  expect(await load()).toEqual(a);
  expect(http).toHaveBeenCalledTimes(1);
  vi.setSystemTime(901000);
  expect(await load()).not.toEqual(a);
  expect(http).toHaveBeenCalledTimes(2);
});
const failures: [string, string, () => Promise<Response>][] = [
  [
    "a timeout",
    "unavailable",
    () => Promise.reject(new DOMException("Timeout", "TimeoutError")),
  ],
  [
    "a plain 500",
    "unavailable",
    () => Promise.resolve(new Response(null, { status: 500 })),
  ],
  [
    "unreadable data",
    "invalid",
    () => Promise.resolve(new Response("not json")),
  ],
];
test.each(failures)(
  "waits 30 seconds after %s before contacting Fink again",
  async (_, error, fail) => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const load = createLoader();
    http
      .mockImplementationOnce(fail)
      .mockResolvedValueOnce(Response.json([row(1, 2)]));
    expect(await load()).toEqual({ error, retryAt: 30000 });
    vi.setSystemTime(29999);
    expect(await load()).toEqual({ error, retryAt: 30000 });
    expect(http).toHaveBeenCalledTimes(1);
    vi.setSystemTime(30000);
    expect(await load()).toMatchObject({ points: [{ deltaNjy: 2 }] });
  },
);
test.each(failures)(
  "marks the last good result as older data after %s",
  async (_, _error, fail) => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const load = createLoader();
    http
      .mockResolvedValueOnce(Response.json([row(1, 2)]))
      .mockImplementationOnce(fail)
      .mockResolvedValueOnce(Response.json([row(1, 3)]));
    const good = await load();
    expect(good).not.toHaveProperty("stale");
    vi.setSystemTime(900000);
    expect(await load()).toEqual({ ...good, stale: true });
    vi.setSystemTime(929999);
    expect(await load()).toEqual({ ...good, stale: true });
    expect(http).toHaveBeenCalledTimes(2);
    vi.setSystemTime(930000);
    const fresh = await load();
    expect(fresh).toMatchObject({
      points: [{ deltaNjy: 3 }],
      fetchedAt: new Date(930000).toISOString(),
    });
    expect(fresh).not.toHaveProperty("stale");
  },
);
test("keeps the last good result for the whole Retry-After interval", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const load = createLoader();
  http
    .mockResolvedValueOnce(Response.json([row(1, 2)]))
    .mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { "Retry-After": "120" } }),
    );
  const good = await load();
  vi.setSystemTime(900000);
  expect(await load()).toEqual({ ...good, stale: true });
  vi.setSystemTime(1019999);
  expect(await load()).toEqual({ ...good, stale: true });
  expect(http).toHaveBeenCalledTimes(2);
});
