const base = "https://api.lsst.fink-portal.org/api/v1";
const ids = ["r:diaObjectId", "r:diaSourceId", "r:diaForcedSourceId"];
export const finite = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x);

// Fink sends 64-bit IDs as bare numbers, which JSON.parse rounds. Node exposes
// the original digits as the reviver's third argument, not yet typed here.
const parseJson = JSON.parse as (
  text: string,
  reviver: (key: string, value: unknown, raw?: { source?: string }) => unknown,
) => unknown;
export const parseRows = (text: string) =>
  parseJson(text, (key, value, raw) =>
    ids.includes(key) && typeof value === "number" ? raw?.source : value,
  );

export type Failure = { error: "unavailable" | "invalid"; retryAt: number };
export type Loaded<T> = T & { fetchedAt: string; stale?: true };
type Entry<T> = {
  cached?: Loaded<T>;
  failure?: Failure;
  active?: Promise<Loaded<T> | Failure>;
};
type Options<T, Q> = {
  path: string;
  // Images need the raw bytes. Everything else reads the text.
  read: (text: string, query: Q, bytes: Uint8Array<ArrayBuffer>) => T;
  body?: (query: Q) => Record<string, string>;
  ttl?: number;
  limit?: number;
  maxBytes?: number;
  provider?: { cooldown: number };
};

function retryTime(value: string | null, now: number) {
  const when =
    value && /^\d+$/.test(value)
      ? now + Number(value) * 1000
      : Date.parse(value ?? "");
  return Number.isSafeInteger(when) && when > now ? when : now + 60000;
}

async function readBytes(response: Response, maxBytes: number) {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error("Fink response is too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let start = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, start);
    start += chunk.byteLength;
  }
  return bytes;
}

// A bounded, per-process cache for one Fink endpoint, keyed by request. Share
// in-flight requests and never treat a failed lookup as a successful empty one.
// After a failure, pause requests and keep serving the last good result if there
// is one. A plain failure pauses one query. A rate limit pauses every query of
// every archive that shares the same provider.
export function createArchive<T extends object, Q = void>({
  path,
  read,
  body,
  ttl = 900000,
  limit = 50,
  maxBytes = 8_000_000,
  provider = { cooldown: 0 },
}: Options<T, Q>) {
  const entries = new Map<string, Entry<T>>();
  function entryFor(key: string) {
    const entry = entries.get(key) ?? {};
    entries.delete(key);
    entries.set(key, entry);
    for (const [other, old] of entries) {
      if (entries.size <= limit) break;
      if (old !== entry && !old.active) entries.delete(other);
    }
    return entry;
  }
  function fallback(entry: Entry<T>, failed: Failure): Loaded<T> | Failure {
    return entry.cached ? { ...entry.cached, stale: true } : failed;
  }
  function fail(
    entry: Entry<T>,
    error: Failure["error"],
    retryAt = Date.now() + 30000,
  ) {
    entry.failure = { error, retryAt };
    return fallback(entry, entry.failure);
  }
  async function request(
    query: Q,
    json: string | undefined,
    entry: Entry<T>,
  ): Promise<Loaded<T> | Failure> {
    let response: Response;
    try {
      response = await fetch(base + path, {
        method: json ? "POST" : "GET",
        headers: json ? { "Content-Type": "application/json" } : undefined,
        body: json,
        signal: AbortSignal.timeout(20000),
        cache: "no-store",
      });
    } catch (e) {
      console.error("Fink request failed", path, e);
      return fail(entry, "unavailable");
    }
    if (!response.ok) {
      console.error("Fink HTTP", response.status, path);
      if (response.status === 429 || response.headers.has("Retry-After")) {
        provider.cooldown = Math.max(
          provider.cooldown,
          retryTime(response.headers.get("Retry-After"), Date.now()),
        );
        return fail(entry, "unavailable", provider.cooldown);
      }
      return fail(entry, "unavailable");
    }
    try {
      const bytes = await readBytes(response, maxBytes);
      entry.cached = {
        ...read(new TextDecoder().decode(bytes), query, bytes),
        fetchedAt: new Date().toISOString(),
      };
      return entry.cached;
    } catch (e) {
      console.error("Fink HTTP", response.status, "reading", path, e);
      return fail(
        entry,
        e instanceof Error && ["TimeoutError", "AbortError"].includes(e.name)
          ? "unavailable"
          : "invalid",
      );
    }
  }
  return async function load(query: Q): Promise<Loaded<T> | Failure> {
    const now = Date.now();
    const json = body && JSON.stringify(body(query));
    const entry = entryFor(json ?? "");
    const { cached, failure } = entry;
    if (cached && now - Date.parse(cached.fetchedAt) < ttl) return cached;
    if (provider.cooldown > now)
      return fallback(entry, {
        error: "unavailable",
        retryAt: provider.cooldown,
      });
    if (failure && failure.retryAt > now) return fallback(entry, failure);
    entry.active ??= request(query, json, entry).finally(() => {
      entry.active = undefined;
    });
    return entry.active;
  };
}
// Shared by every archive the application uses.
export const fink = { cooldown: 0 };
