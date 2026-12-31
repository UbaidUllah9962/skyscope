"use client";
import { useEffect, useRef, useState } from "react";
import { Download, Minus, Plus, RefreshCw } from "lucide-react";
import { time, type Band } from "@/lib/compare";
import { cutoutPath, type Kind, type Stretch } from "@/lib/cutouts";

export const stretchLabels: Record<Stretch, string> = {
  sigmoid: "Standard",
  linear: "Linear",
  log: "Logarithmic",
};
type State =
  | { status: "loading" }
  | { status: "ready"; src: string }
  | { status: "missing" }
  | { status: "failed"; retryAt: number; waiting: boolean };
const failure = (retryAt = 0): State => ({
  status: "failed",
  retryAt,
  waiting: retryAt > Date.now(),
});

function Picture({
  url,
  alt,
  widest,
  onSize,
}: {
  url: string;
  alt: string;
  widest: number;
  onSize(url: string, width: number): void;
}) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const request = new AbortController();
    let src: string | undefined;
    (async () => {
      const response = await fetch(url, { signal: request.signal });
      if (response.status === 404) return setState({ status: "missing" });
      if (!response.ok) {
        const { retryAt } = await response.json();
        return setState(failure(Number(retryAt) || 0));
      }
      const image = await response.blob();
      if (request.signal.aborted) return;
      src = URL.createObjectURL(image);
      setState({ status: "ready", src });
    })().catch(() => {
      if (!request.signal.aborted) setState(failure());
    });
    return () => {
      request.abort();
      if (src) URL.revokeObjectURL(src);
    };
  }, [url, attempt]);
  // The server repeats a failure until then, so wait before offering a retry.
  const retryAt = state.status === "failed" ? state.retryAt : 0,
    waiting = state.status === "failed" && state.waiting;
  useEffect(() => {
    if (!retryAt) return;
    const timer = setTimeout(
      () => setState(failure()),
      Math.min(Math.max(0, retryAt - Date.now()), 2 ** 31 - 1),
    );
    return () => clearTimeout(timer);
  }, [retryAt]);
  // Keep the middle, where the alert is, in view when the zoom changes.
  useEffect(() => {
    const box = frame.current;
    if (!box) return;
    box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2;
    box.scrollTop = (box.scrollHeight - box.clientHeight) / 2;
  }, [zoom]);

  if (state.status !== "ready")
    return (
      <div className="cutout-frame cutout-message" role="status">
        {state.status === "loading" && <p>Loading image…</p>}
        {state.status === "missing" && (
          <p>Fink has no image of this kind for this alert.</p>
        )}
        {state.status === "failed" && (
          <>
            <p>
              We couldn’t load this image.
              {waiting &&
                ` Try again after ${new Date(retryAt).toLocaleTimeString()}.`}
            </p>
            <button
              className="original"
              disabled={waiting}
              onClick={() => {
                setState({ status: "loading" });
                setAttempt((n) => n + 1);
              }}
            >
              <RefreshCw size={16} />
              Retry
            </button>
          </>
        )}
      </div>
    );
  return (
    <>
      <div
        ref={frame}
        className="cutout-frame"
        role="group"
        aria-label={alt}
        tabIndex={zoom > 1 ? 0 : undefined}
      >
        <div style={{ width: zoom * 100 + "%", height: zoom * 100 + "%" }}>
          {/* A tiny preview that must keep its exact pixels. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={state.src}
            alt={alt}
            // Every pixel covers the same angle, so show them at one size.
            style={{
              width: (width && widest ? width / widest : 1) * 100 + "%",
            }}
            onLoad={(e) => {
              const { naturalWidth } = e.currentTarget;
              setWidth(naturalWidth);
              onSize(url, naturalWidth);
            }}
            onError={() => setState(failure())}
          />
        </div>
      </div>
      <div className="cutout-zoom">
        <button
          className="icon"
          aria-label={"Zoom out, " + alt}
          disabled={zoom === 1}
          onClick={() => setZoom(zoom / 2)}
        >
          <Minus size={17} />
        </button>
        <span aria-live="polite">{zoom}×</span>
        <button
          className="icon"
          aria-label={"Zoom in, " + alt}
          disabled={zoom === 4}
          onClick={() => setZoom(zoom * 2)}
        >
          <Plus size={17} />
        </button>
        {zoom > 1 && (
          <button className="reset" onClick={() => setZoom(1)}>
            Reset zoom
          </button>
        )}
      </div>
    </>
  );
}

export type PanelProps = {
  title: string;
  note: string;
  objectId: string;
  sourceId: string | null;
  band: Band;
  mjdTai: number;
  kind: Kind;
  stretch: Stretch;
  widest: number;
  onSize(url: string, width: number): void;
};
export default function CutoutPanel({
  title,
  note,
  objectId,
  sourceId,
  band,
  mjdTai,
  kind,
  stretch,
  widest,
  onSize,
}: PanelProps) {
  const url =
    sourceId && cutoutPath({ sourceId, kind, stretch, format: "png" });
  return (
    <figure className="cutout">
      <figcaption>
        <h3>{title}</h3>
        <p>{note}</p>
      </figcaption>
      {url ? (
        // A new address starts over, so old pixels never get a new caption.
        <Picture
          key={url}
          url={url}
          alt={`${kind} image, ${band} filter, alert at MJD ${time(mjdTai)}, object ${objectId}`}
          widest={widest}
          onSize={onSize}
        />
      ) : (
        <div className="cutout-frame cutout-message">
          <p>
            Fink didn’t give an alert ID for this measurement, so its image
            can’t be requested. The measurement itself is still valid.
          </p>
        </div>
      )}
      <dl>
        <dt>Image</dt>
        <dd>{kind}</dd>
        <dt>Alert time</dt>
        <dd>{time(mjdTai)} MJD (TAI)</dd>
        <dt>Filter</dt>
        <dd>{band}</dd>
        <dt>Alert ID</dt>
        <dd>{sourceId ?? "Not reported"}</dd>
        <dt>Contrast</dt>
        <dd>{stretchLabels[stretch]}</dd>
      </dl>
      {sourceId && (
        <a
          href={cutoutPath({ sourceId, kind, stretch, format: "fits" })}
          download
          aria-label={`Download original FITS, ${kind}, alert ${sourceId}`}
        >
          <Download size={16} />
          Original FITS
        </a>
      )}
    </figure>
  );
}
