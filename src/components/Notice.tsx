"use client";
import { useEffect, useState } from "react";
import { RefreshCw, ArrowUpRight } from "lucide-react";
export default function Notice({
  source,
  message,
  retryAt,
  empty = false,
}: {
  source: string;
  message: string;
  retryAt?: number;
  empty?: boolean;
}) {
  const [ready, setReady] = useState(!retryAt);
  useEffect(() => {
    if (!retryAt) return;
    let timer: ReturnType<typeof setTimeout>;
    function wait(until: number) {
      const delta = until - Date.now();
      if (delta <= 0) setReady(true);
      else timer = setTimeout(() => wait(until), Math.min(delta, 2 ** 31 - 1));
    }
    wait(retryAt);
    return () => clearTimeout(timer);
  }, [retryAt]);
  return (
    <main className="wrap card notice">
      <h2 role="alert">{message}</h2>
      {retryAt && !ready && (
        <p>
          Try again after {new Date(Math.min(retryAt, 8.64e15)).toUTCString()}.
        </p>
      )}
      {!empty && (
        <button
          className="original"
          disabled={!ready}
          onClick={() => window.location.reload()}
        >
          <RefreshCw size={16} />
          Retry
        </button>
      )}
      <a href={source} target="_blank" rel="noreferrer">
        Check Fink <ArrowUpRight size={16} />
      </a>
    </main>
  );
}
