import type { Failure } from "./archive";

export const problem = (status: number, body: object, headers?: HeadersInit) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });

// Says when to try again, so a page can show it.
export function failed({ error, retryAt }: Failure) {
  const wait = Math.max(1, Math.ceil((retryAt - Date.now()) / 1000));
  return problem(
    error === "invalid" ? 502 : 503,
    { error, retryAt },
    { "Retry-After": String(wait) },
  );
}
