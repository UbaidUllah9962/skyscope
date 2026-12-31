import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/cutouts/[sourceId]/route";
import { fink } from "./archive";
import { cutoutBody, cutoutPath, parseCutout, readCutout } from "./cutouts";

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 255, 0, 254]);
const fits = new TextEncoder().encode("SIMPLE  =                    T");
const parse = (id: string, query = "") =>
  parseCutout(id, new URLSearchParams(query));

describe("parseCutout", () => {
  it("uses the science image with standard contrast by default", () => {
    expect(parse("313761043604045881")).toEqual({
      sourceId: "313761043604045881",
      kind: "Science",
      stretch: "sigmoid",
      format: "png",
    });
  });
  it.each([
    ["12x", ""],
    ["9223372036854775808", ""],
    ["12", "kind=All"],
    ["12", "kind=science"],
    ["12", "stretch=power"],
    ["12", "format=array"],
  ])("refuses %s?%s", (id, query) => {
    expect(parse(id, query)).toBeNull();
  });
  it("round trips its own links", () => {
    const query = {
      sourceId: "12",
      kind: "Difference",
      stretch: "log",
      format: "png",
    } as const;
    const url = new URL("http://x" + cutoutPath(query));
    expect(parseCutout("12", url.searchParams)).toEqual(query);
  });
  it("ignores contrast for original files, so they share one address", () => {
    expect(parse("12", "format=fits&stretch=log")?.stretch).toBe("sigmoid");
  });
});

it("asks Fink for exactly one image", () => {
  expect(cutoutBody(parse("12", "kind=Template&stretch=linear")!)).toEqual({
    diaSourceId: "12",
    kind: "Template",
    "output-format": "PNG",
    stretch: "linear",
  });
  expect(cutoutBody(parse("12", "format=fits")!)).toEqual({
    diaSourceId: "12",
    kind: "Science",
    "output-format": "FITS",
  });
});

it("tells an absent image from an unreadable one", () => {
  const query = parse("12")!;
  expect(readCutout(png, query)).toEqual({ bytes: png });
  expect(readCutout(new Uint8Array(), query)).toEqual({ bytes: null });
  expect(() => readCutout(fits, query)).toThrow();
  expect(() => readCutout(png, { ...query, format: "fits" })).toThrow();
});

describe("GET /api/cutouts/[sourceId]", () => {
  const http = vi.fn();
  const get = (id: string, query = "") =>
    GET(new Request(`http://x/api/cutouts/${id}${query}`), {
      params: Promise.resolve({ sourceId: id }),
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
  it("returns the image bytes unchanged", async () => {
    http.mockResolvedValueOnce(new Response(png));
    const response = await get("101");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(png);
  });
  it("names a downloaded original after its alert and kind", async () => {
    http.mockResolvedValueOnce(new Response(fits));
    const response = await get("102", "?kind=Template&format=fits");
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="102_Template.fits"',
    );
  });
  it("answers 404 when Fink sends an empty file", async () => {
    http.mockResolvedValueOnce(new Response(""));
    expect((await get("103")).status).toBe(404);
  });
  it("refuses bad requests without asking Fink", async () => {
    expect((await get("x")).status).toBe(400);
    expect((await get("104", "?kind=All")).status).toBe(400);
    expect(http).not.toHaveBeenCalled();
  });
  it("passes on when to try again and is not cached", async () => {
    http.mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { "Retry-After": "40" } }),
    );
    const response = await get("105");
    expect(response.status).toBe(503);
    expect(Number(response.headers.get("Retry-After"))).toBeGreaterThan(30);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect((await response.json()).retryAt).toBeGreaterThan(Date.now());
  });
  it("does not serve a web page as an image", async () => {
    http.mockResolvedValueOnce(new Response("<html>Sorry</html>"));
    expect((await get("106")).status).toBe(502);
  });
});
