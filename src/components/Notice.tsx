"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw, ArrowUpRight } from "lucide-react";
export default function Notice({
  source,
  message,
  retryAt,
  empty = false,
  hint,
  heading = false,
  showExample = false,
  section = false,
  clearHref,
}: {
  source?: string;
  message: string;
  hint?: string;
  heading?: boolean;
  showExample?: boolean;
  section?: boolean;
  clearHref?: string;
  retryAt?: number;
  empty?: boolean;
}) {
  const Title = heading ? "h1" : "h2";
  const Wrapper = section ? "section" : "main";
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
    <Wrapper
      id={section ? undefined : "main"}
      className={"card notice" + (section ? "" : " wrap")}
    >
      <div role="alert">
        <Title>{message}</Title>
      </div>
      {hint && <p>{hint}</p>}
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
      {clearHref && (
        <Link href={clearHref} className="action" prefetch={false}>
          Clear filters
        </Link>
      )}
      {showExample && (
        <Link href="/" className="action" prefetch={false}>
          Open the example
        </Link>
      )}
      {source && (
        <a href={source} target="_blank" rel="noreferrer">
          Check Fink <ArrowUpRight size={16} />
        </a>
      )}
    </Wrapper>
  );
}
