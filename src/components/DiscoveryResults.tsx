"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Telescope,
} from "lucide-react";
import { bands, flux, time, uncertainty } from "@/lib/compare";
import {
  feedLabel,
  parseView,
  serializeView,
  sorts,
  viewObjects,
  type FeedQuery,
  type FoundObject,
  type View,
} from "@/lib/discovery";
import { objectPath, sourceUrl } from "@/lib/object-id";
import StaleNotice, { utc } from "./StaleNotice";

const size = 25;
const sortLabels = {
  latest: "Latest first",
  high: "Highest flux first",
  low: "Lowest flux first",
};
const headings = [
  "Object",
  "Time · MJD (TAI)",
  "Filter",
  "Difference flux (nJy)",
  "Uncertainty (nJy)",
  "Alerts",
  "Position (degrees)",
  "Open",
];
const degrees = (value: number) => value.toFixed(5).replace("-", "−");

export function DiscoveryHead() {
  return (
    <thead role="rowgroup">
      <tr role="row">
        {headings.map((h) => (
          <th key={h} scope="col" role="columnheader">
            {h}
          </th>
        ))}
      </tr>
    </thead>
  );
}

function Row({ item: { objectId, latest, alerts } }: { item: FoundObject }) {
  const { band, position } = latest;
  const cells = [
    latest.mjdTai === null ? "Not reported" : time(latest.mjdTai),
    band ? (
      <span className="band" data-band={band}>
        <i />
        {band}
      </span>
    ) : (
      "Not reported"
    ),
    latest.deltaNjy === null ? "Not reported" : flux(latest.deltaNjy),
    uncertainty(latest.errorNjy),
    alerts,
    position
      ? `RA ${degrees(position.raDeg)}, Dec ${degrees(position.decDeg)}`
      : "Not reported",
    <span className="row-links" key="links">
      <Link
        href={objectPath(objectId)}
        prefetch={false}
        aria-label={"View light curve of " + objectId}
      >
        View light curve
      </Link>
      <a
        href={sourceUrl(objectId)}
        target="_blank"
        rel="noreferrer"
        aria-label={"View on Fink, object " + objectId}
      >
        View on Fink <ArrowUpRight size={14} />
      </a>
    </span>,
  ];
  return (
    <tr role="row">
      <th scope="row" role="rowheader">
        {objectId}
      </th>
      {cells.map((cell, i) => (
        <td key={headings[i + 1]} role="cell" data-label={headings[i + 1]}>
          {cell}
        </td>
      ))}
    </tr>
  );
}

type Props = {
  query: FeedQuery;
  objects: FoundObject[];
  alerts: number;
  returned: number;
  skipped: number;
  fetchedAt: string;
  stale?: boolean;
};
export default function DiscoveryResults({
  query,
  objects,
  alerts,
  returned,
  skipped,
  fetchedAt,
  stale,
}: Props) {
  const search = useSearchParams();
  const view = parseView(search);
  const rows = viewObjects(objects, view);
  const page = Math.min(
    view.page,
    Math.max(0, Math.ceil(rows.length / size) - 1),
  );
  const start = page * size;
  const visible = rows.slice(start, start + size);
  // Local choices update the URL without asking the server or Fink again.
  function update(change: Partial<View>) {
    const next = serializeView(new URLSearchParams(window.location.search), {
      ...view,
      page: 0,
      ...change,
    });
    window.history.replaceState(null, "", next ? "?" + next : "/discover");
  }
  const newest = objects[0].latest.mjdTai;
  const oneTime =
    objects.length > 1 &&
    newest !== null &&
    objects.every((o) => o.latest.mjdTai === newest);
  const range =
    query.from || query.to
      ? `Matching alerts${query.from ? " from " + query.from : ""}${query.to ? " up to " + query.to : ""}`
      : "Latest matching alerts";
  const present = bands.filter((b) => objects.some((o) => o.latest.band === b));
  return (
    <>
      {stale && <StaleNotice subject="alerts" fetchedAt={fetchedAt} />}
      <section className="card measurements" aria-labelledby="found">
        <div className="table-top">
          <h2 id="found">
            <Telescope />
            {range}
          </h2>
          <div className="page">
            <span aria-live="polite">
              {rows.length ? start + 1 : 0}–{start + visible.length} of{" "}
              {rows.length}
            </span>
            <button
              className="icon"
              aria-label="Previous page"
              onClick={() => update({ page: page - 1 })}
              disabled={!page}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              className="icon"
              aria-label="Next page"
              onClick={() => update({ page: page + 1 })}
              disabled={start + size >= rows.length}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
        <div className="scope">
          <p role="status">
            <strong>{alerts}</strong> {alerts === 1 ? "alert" : "alerts"} for{" "}
            <strong>{objects.length}</strong>{" "}
            {objects.length === 1 ? "object" : "objects"} in{" "}
            {feedLabel(query.tag)}.
            {newest !== null && <> Newest at {time(newest)} MJD (TAI).</>}
          </p>
          <p>
            {returned >= query.n
              ? `This is a sample limited to ${query.n} alerts, so more may match. `
              : ""}
            {oneTime &&
              "Every object here was last seen at the same observation time. "}
            {skipped > 0 &&
              `${skipped} unusable ${skipped === 1 ? "row was" : "rows were"} skipped. `}
            Retrieved {utc(fetchedAt)}.
          </p>
        </div>
        <div className="local">
          <div
            className="filters"
            role="group"
            aria-label="Latest filter, within these results"
          >
            <div>Within these results</div>
            {present.map((b) => (
              <button
                key={b}
                data-band={b}
                aria-pressed={view.band === b}
                aria-label={b + " filter"}
                onClick={() => update({ band: view.band === b ? null : b })}
              >
                <i />
                {b}
                <span>{objects.filter((o) => o.latest.band === b).length}</span>
              </button>
            ))}
          </div>
          <label>
            Sort
            <select
              value={view.sort}
              onChange={(e) =>
                update({ sort: sorts.find((s) => s === e.target.value) })
              }
            >
              {sorts.map((s) => (
                <option key={s} value={s}>
                  {sortLabels[s]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {rows.length ? (
          <div
            className="scroll"
            role="region"
            aria-labelledby="found"
            tabIndex={0}
          >
            <table className="found" role="table">
              <caption className="sr">
                Objects with matching alerts. Each row shows the latest matching
                alert.
              </caption>
              <DiscoveryHead />
              <tbody role="rowgroup">
                {visible.map((item) => (
                  <Row key={item.objectId} item={item} />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="none">
            <p>
              None of these results were last seen in the {view.band} filter.
            </p>
            <button className="action" onClick={() => update({ band: null })}>
              Show all filters
            </button>
          </div>
        )}
        <div className="table-bottom">
          <span>
            Values come from each object’s latest matching alert. Open an object
            for all the measurements Fink returns, including alerts outside this
            feed.
          </span>
        </div>
      </section>
    </>
  );
}
