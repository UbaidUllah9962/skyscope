import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { parseRows } from "./archive";
import { createLoader, normalize } from "./fink";
import { exampleId } from "./object-id";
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
test("reports the position of the latest measurement that has one", () => {
  const { position } = normalize([
    { ...row(3, 1), "r:ra": null, "r:dec": null },
    { ...row(2, 1), "r:ra": 61.96, "r:dec": -48.71 },
    { ...row(1, 1), "r:ra": 10, "r:dec": 10 },
  ]);
  expect(position).toEqual({ raDeg: 61.96, decDeg: -48.71 });
  expect(normalize([row(1, 1)]).position).toBeNull();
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
    expect(await createLoader()(exampleId)).toMatchObject({ error: "invalid" });
  },
);
test("timeout", async () => {
  http.mockRejectedValue(new DOMException("Timeout", "TimeoutError"));
  expect(await createLoader()(exampleId)).toMatchObject({
    error: "unavailable",
  });
});
test("503 errors are not cached as an empty result", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const load = createLoader();
  http
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json([]));
  expect(await load(exampleId)).toMatchObject({ error: "unavailable" });
  vi.setSystemTime(30000);
  expect(await load(exampleId)).toMatchObject({ points: [] });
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
    expect(await load(exampleId)).toEqual({
      error: "unavailable",
      retryAt: 42000,
    });
    vi.setSystemTime(41000);
    await load(exampleId);
    expect(http).toHaveBeenCalledTimes(1);
    vi.setSystemTime(42000);
    expect(await load(exampleId)).toMatchObject({ points: [] });
  },
);
test("coalesces the fixed server query and preserves the retrieval timestamp for 15 minutes", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(1000);
  const load = createLoader();
  http.mockImplementation(() => Promise.resolve(Response.json([row(1, 2)])));
  const [a, b] = await Promise.all([load(exampleId), load(exampleId)]);
  expect(a).toEqual(b);
  expect(JSON.parse(http.mock.calls[0][1].body)).toEqual({
    diaObjectId: exampleId,
    columns:
      "r:diaSourceId,r:midpointMjdTai,r:band,r:psfFlux,r:psfFluxErr,r:ra,r:dec",
    "output-format": "json",
  });
  vi.setSystemTime(900000);
  expect(await load(exampleId)).toEqual(a);
  expect(http).toHaveBeenCalledTimes(1);
  vi.setSystemTime(901000);
  expect(await load(exampleId)).not.toEqual(a);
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
    expect(await load(exampleId)).toEqual({ error, retryAt: 30000 });
    vi.setSystemTime(29999);
    expect(await load(exampleId)).toEqual({ error, retryAt: 30000 });
    expect(http).toHaveBeenCalledTimes(1);
    vi.setSystemTime(30000);
    expect(await load(exampleId)).toMatchObject({ points: [{ deltaNjy: 2 }] });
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
    const good = await load(exampleId);
    expect(good).not.toHaveProperty("stale");
    vi.setSystemTime(900000);
    expect(await load(exampleId)).toEqual({ ...good, stale: true });
    vi.setSystemTime(929999);
    expect(await load(exampleId)).toEqual({ ...good, stale: true });
    expect(http).toHaveBeenCalledTimes(2);
    vi.setSystemTime(930000);
    const fresh = await load(exampleId);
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
  const good = await load(exampleId);
  vi.setSystemTime(900000);
  expect(await load(exampleId)).toEqual({ ...good, stale: true });
  vi.setSystemTime(1019999);
  expect(await load(exampleId)).toEqual({ ...good, stale: true });
  expect(http).toHaveBeenCalledTimes(2);
});
const rawRow = (id: string, t = 1) =>
  `{"r:diaSourceId":${id},"r:midpointMjdTai":${t},"r:band":"i","r:psfFlux":2,"r:psfFluxErr":1}`;
test("keeps adjacent long source IDs exact when Fink sends bare numbers", () => {
  const { points } = normalize(
    parseRows(
      `[${rawRow("171413872243638287")},${rawRow("171413872243638288", 2)}]`,
    ),
  );
  expect(points.map((p) => p.sourceId)).toEqual([
    "171413872243638287",
    "171413872243638288",
  ]);
  expect(points[0].mjdTai).toBe(1);
});
test("accepts quoted source IDs and keeps rows whose ID is unusable", () => {
  const { points, skipped } = normalize(
    parseRows(
      `[${rawRow('"171413872243638287"')},${rawRow("null", 2)},${rawRow("1.5e17", 3)}]`,
    ),
  );
  expect(points.map((p) => p.sourceId)).toEqual([
    "171413872243638287",
    null,
    null,
  ]);
  expect(skipped).toBe(0);
});
test("never trusts a source ID that was already parsed as a number", () => {
  const { points } = normalize([{ ...row(1, 2), "r:diaSourceId": 123 }]);
  expect(points[0].sourceId).toBeNull();
});

const other = "313761043604045881";
const requestedId = (call: unknown[]) =>
  JSON.parse((call[1] as RequestInit).body as string).diaObjectId;
test("keeps two objects apart when their responses arrive in reverse order", async () => {
  const replies = new Map<string, (r: Response) => void>();
  http.mockImplementation(
    (...call: unknown[]) =>
      new Promise((resolve) => replies.set(requestedId(call), resolve)),
  );
  const load = createLoader();
  const first = load(exampleId),
    second = load(other);
  replies.get(other)!(Response.json([row(1, 22)]));
  replies.get(exampleId)!(Response.json([row(1, 11)]));
  expect(await first).toMatchObject({
    objectId: exampleId,
    points: [{ deltaNjy: 11 }],
  });
  expect(await second).toMatchObject({
    objectId: other,
    points: [{ deltaNjy: 22 }],
  });
  expect(await load(exampleId)).toMatchObject({ points: [{ deltaNjy: 11 }] });
  expect(http).toHaveBeenCalledTimes(2);
});
test("a failure for one object does not pause another", async () => {
  const load = createLoader();
  http
    .mockResolvedValueOnce(new Response("not json"))
    .mockResolvedValueOnce(Response.json([row(1, 2)]));
  expect(await load(exampleId)).toMatchObject({ error: "invalid" });
  expect(await load(other)).toMatchObject({ objectId: other });
});
test("HTTP 429 pauses every object but keeps saved results readable", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const load = createLoader();
  http
    .mockResolvedValueOnce(Response.json([row(1, 2)]))
    .mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { "Retry-After": "120" } }),
    );
  const good = await load(exampleId);
  vi.setSystemTime(900000);
  expect(await load(other)).toEqual({ error: "unavailable", retryAt: 1020000 });
  expect(await load(exampleId)).toEqual({ ...good, stale: true });
  expect(await load("5")).toEqual({ error: "unavailable", retryAt: 1020000 });
  expect(http).toHaveBeenCalledTimes(2);
});
test("drops the least recently used object when the cache is full", async () => {
  http.mockImplementation(() => Promise.resolve(Response.json([row(1, 2)])));
  const load = createLoader(900000, 2);
  await load("1");
  await load("2");
  await load("1");
  await load("3");
  expect(http).toHaveBeenCalledTimes(3);
  await load("1");
  expect(http).toHaveBeenCalledTimes(3);
  await load("2");
  expect(http).toHaveBeenCalledTimes(4);
});
