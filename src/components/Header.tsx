"use client";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { mapPath } from "@/lib/sky";

export default function Header({
  objectId,
  source,
  hero,
}: {
  objectId: string;
  source: string;
  hero: boolean;
}) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(objectId);
      setStatus("Copied!");
    } catch {
      const range = document.createRange();
      range.selectNodeContents(document.getElementById("number")!);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
      setStatus("ID selected for copying");
    }
    setTimeout(() => setStatus(""), 2500);
  }
  const id = (
    <span className="id">
      <span id="number">{objectId}</span>
      <button
        className="icon"
        title="Copy ID"
        aria-label="Copy ID"
        onClick={copy}
      >
        {status === "Copied!" ? <Check size={17} /> : <Copy size={16} />}
      </button>
      <span className="copy-status" role="status">
        {status}
      </span>
    </span>
  );
  return (
    <header className={hero ? "hero" : "object-header"}>
      <div className="wrap mast">
        {hero ? (
          <div>
            <h1>
              SkyScope
              <svg
                aria-hidden="true"
                viewBox="0 0 44 40"
                width="42"
                height="40"
              >
                <path
                  fill="#b99aff"
                  d="M15 6Q16 22 29 22Q16 23 15 39Q14 23 1 22Q14 22 15 6"
                />
                <path
                  fill="#d8c6ff"
                  d="M32 0Q33 9 41 10Q33 11 32 20Q31 11 23 10Q31 9 32 0"
                />
              </svg>
            </h1>
            <div className="object">Rubin object {id}</div>
          </div>
        ) : (
          <h1>Rubin object {id}</h1>
        )}
        <div className="mast-links">
          {hero && (
            <Link href="/discover" className="action" prefetch={false}>
              Discover more objects
            </Link>
          )}
          {!hero && (
            <Link
              href={mapPath({ objectId })}
              className="action"
              prefetch={false}
            >
              Locate on map
            </Link>
          )}
          <a
            href={source}
            className="original"
            target="_blank"
            rel="noreferrer"
          >
            View original observations <ArrowUpRight size={17} />
          </a>
        </div>
      </div>
    </header>
  );
}
