import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createArchive } from "./archive";

const http = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  vi.stubGlobal("fetch", http);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  http.mockReset();
});
const read = (text: string) => ({ text });

test("a rate limit on one endpoint pauses the others", async () => {
  const provider = { cooldown: 0 };
  const post = createArchive({
    path: "/tags",
    body: (tag: string) => ({ tag }),
    read,
    provider,
  });
  const get = createArchive({ path: "/tags", read, provider });
  http.mockResolvedValueOnce(
    new Response(null, { status: 429, headers: { "Retry-After": "42" } }),
  );
  const paused = { error: "unavailable", retryAt: 42000 };
  expect(await post("in_tns")).toEqual(paused);
  expect(await get()).toEqual(paused);
  expect(http).toHaveBeenCalledTimes(1);
});
test("rejects a response over the size limit instead of reading it all", async () => {
  const load = createArchive({ path: "/tags", read, maxBytes: 10 });
  http.mockResolvedValueOnce(new Response("x".repeat(11)));
  expect(await load()).toMatchObject({ error: "invalid" });
  vi.setSystemTime(30000);
  http.mockResolvedValueOnce(new Response("x".repeat(10)));
  expect(await load()).toMatchObject({ text: "x".repeat(10) });
});
test("uses GET without a body when there are no parameters", async () => {
  http.mockResolvedValueOnce(new Response("{}"));
  await createArchive({ path: "/tags", read })();
  expect(http.mock.calls[0][0]).toBe(
    "https://api.lsst.fink-portal.org/api/v1/tags",
  );
  expect(http.mock.calls[0][1]).toMatchObject({ method: "GET" });
  expect(http.mock.calls[0][1].body).toBeUndefined();
});
