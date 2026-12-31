import { bands, type Point } from "./compare";
export const exampleId = "313761043604045880";
export const source = "https://lsst.fink-portal.org/" + exampleId;
const api = "https://api.lsst.fink-portal.org/api/v1/sources";
const fields = "r:midpointMjdTai,r:band,r:psfFlux,r:psfFluxErr";
const finite = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x);

export function normalize(input: unknown) {
  if (!Array.isArray(input)) throw new Error("Unexpected Fink response");
  const points: Point[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const mjdTai = row["r:midpointMjdTai"],
      deltaNjy = row["r:psfFlux"],
      error = row["r:psfFluxErr"];
    const band = bands.find((b) => b === row["r:band"]);
    if (!band || !finite(mjdTai) || !finite(deltaNjy)) continue;
    points.push({
      band,
      mjdTai,
      deltaNjy,
      errorNjy: finite(error) && error > 0 ? error : null,
    });
  }
  if (input.length && !points.length) throw new Error("No usable rows");
  points.sort((a, b) => a.mjdTai - b.mjdTai);
  return { points, skipped: input.length - points.length };
}

type Result = ReturnType<typeof normalize> & {
  objectId: string;
  fetchedAt: string;
  stale?: true;
};
type Failure = { error: "unavailable" | "invalid"; retryAt: number };
type ResponseData = Result | Failure;

function retryTime(value: string | null, now: number) {
  const when =
    value && /^\d+$/.test(value)
      ? now + Number(value) * 1000
      : Date.parse(value ?? "");
  return Number.isSafeInteger(when) && when > now ? when : now + 60000;
}

// One entry per server process for this one fixed query. Share in-flight requests
// and never treat a failed lookup as a successful empty observation set. After a
// failure, pause requests and keep serving the last good result if there is one.
export function createLoader(ttl = 900000) {
  let cached: Result | undefined;
  let active: Promise<ResponseData> | undefined;
  let failure: Failure | undefined;
  function fallback(failed: Failure): ResponseData {
    return cached ? { ...cached, stale: true } : failed;
  }
  function fail(error: Failure["error"], retryAt = Date.now() + 30000) {
    failure = { error, retryAt };
    return fallback(failure);
  }
  async function request(): Promise<ResponseData> {
    let response: Response;
    try {
      response = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diaObjectId: exampleId,
          columns: fields,
          "output-format": "json",
        }),
        signal: AbortSignal.timeout(20000),
        cache: "no-store",
      });
    } catch (e) {
      console.error("Fink request failed", e);
      return fail("unavailable");
    }
    if (!response.ok) {
      console.error("Fink HTTP", response.status);
      if (response.status === 429 || response.headers.has("Retry-After")) {
        return fail(
          "unavailable",
          retryTime(response.headers.get("Retry-After"), Date.now()),
        );
      }
      return fail("unavailable");
    }
    try {
      const result = normalize(await response.json());
      cached = {
        ...result,
        objectId: exampleId,
        fetchedAt: new Date().toISOString(),
      };
      return cached;
    } catch (e) {
      console.error("Fink HTTP", response.status, "reading measurements", e);
      return fail(
        e instanceof Error && ["TimeoutError", "AbortError"].includes(e.name)
          ? "unavailable"
          : "invalid",
      );
    }
  }
  return async function load(): Promise<ResponseData> {
    const now = Date.now();
    if (cached && now - Date.parse(cached.fetchedAt) < ttl) return cached;
    if (failure && failure.retryAt > now) return fallback(failure);
    active ??= request().finally(() => {
      active = undefined;
    });
    return active;
  };
}
export const loadExample = createLoader(
  process.env.NODE_ENV === "production" ? 900000 : 0,
);
