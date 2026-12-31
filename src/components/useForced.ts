import { useEffect, useState } from "react";
import type { Loaded } from "@/lib/archive";
import { forcedPath, type ForcedData } from "@/lib/forced";

export type ForcedState =
  | { status: "off" | "loading" }
  | { status: "failed"; retryAt: number | null; retry(): void }
  | { status: "ready"; data: Loaded<ForcedData> };

// Loads the forced readings the first time they are wanted, then keeps them.
export function useForced(objectId: string, wanted: boolean): ForcedState {
  const [data, setData] = useState<Loaded<ForcedData> | null>(null);
  const [failure, setFailure] = useState<{ retryAt: number | null } | null>(
    null,
  );
  const needed = wanted && !data && !failure;
  useEffect(() => {
    if (!needed) return;
    const request = new AbortController();
    fetch(forcedPath(objectId), { signal: request.signal })
      .then(async (response) => {
        const body = await response.json();
        if (response.ok) setData(body);
        else setFailure({ retryAt: body.retryAt ?? null });
      })
      .catch(() => {
        if (!request.signal.aborted) setFailure({ retryAt: null });
      });
    return () => request.abort();
  }, [objectId, needed]);
  if (!wanted) return { status: "off" };
  if (data) return { status: "ready", data };
  if (failure)
    return { status: "failed", ...failure, retry: () => setFailure(null) };
  return { status: "loading" };
}
