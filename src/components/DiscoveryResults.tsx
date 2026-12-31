"use client";
import { useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDownWideNarrow, Telescope } from "lucide-react";
import type { Failure, Loaded } from "@/lib/archive";
import { bands, flux, time, uncertainty, type Band } from "@/lib/compare";
import {
  feedLabel,
  mostCommonBand,
  parseView,
  placeName,
  serializeView,
  sorts,
  viewObjects,
  type FeedQuery,
  type FoundObject,
  type View,
} from "@/lib/discovery";
import { objectPath } from "@/lib/object-id";
import { gaps, rankObjects, type History } from "@/lib/ranking";
import { mapPath } from "@/lib/sky";
import Pager from "./Pager";
import RankingTable from "./RankingTable";
import { BandName, OpenLinks, ResultsHead, ResultsRow } from "./ResultsTable";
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

export const DiscoveryHead = () => <ResultsHead headings={headings} />;

function Row({
  item: { objectId, latest, alerts },
  query,
}: {
  item: FoundObject;
  query: FeedQuery;
}) {
  const { band, position } = latest;
  return (
    <ResultsRow
      headings={headings}
      objectId={objectId}
      cells={[
        latest.mjdTai === null ? "Not reported" : time(latest.mjdTai),
        band ? <BandName band={band} /> : "Not reported",
        latest.deltaNjy === null ? "Not reported" : flux(latest.deltaNjy),
        uncertainty(latest.errorNjy),
        alerts,
        position ? placeName(position) : "Not reported",
        <OpenLinks
          key="links"
          objectId={objectId}
          position={position}
          query={query}
          curve={objectPath(objectId)}
        />,
      ]}
    />
  );
}

function FilterChoice({
  title,
  label,
  counts,
  current,
  onPick,
}: {
  title: string;
  label: string;
  counts: { band: Band; count: number }[];
  current: Band | null;
  onPick: (band: Band) => void;
}) {
  return (
    <div className="filters" role="group" aria-label={label}>
      <div>{title}</div>
      {counts.map(({ band, count }) => (
        <button
          key={band}
          data-band={band}
          aria-pressed={band === current}
          aria-label={`${band} ${count} ${count === 1 ? "object" : "objects"}`}
          onClick={() => onPick(band)}
        >
          <i />
          {band} <span>{count}</span>
        </button>
      ))}
    </div>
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
  // Present only when the visitor asked for a ranking.
  ranking?: Loaded<{ histories: History[]; skipped: number }> | Failure;
};
export default function DiscoveryResults({
  query,
  objects,
  alerts,
  returned,
  skipped,
  fetchedAt,
  stale,
  ranking,
}: Props) {
  const router = useRouter();
  const [loading, startLoading] = useTransition();
  const search = useSearchParams();
  const view = parseView(search);
  const loaded = ranking && !("error" in ranking) ? ranking : null;
  const histories = loaded?.histories;
  const band = loaded && view.rank;
  const changes = (b: Band) =>
    rankObjects(histories ?? [], b, view.gap, objects.length);
  const { ranked, excluded } = band
    ? changes(band)
    : { ranked: [], excluded: 0 };
  const quick = ranked.filter((r) => r.days < 1 / 24).length;
  const rows = band ? ranked : viewObjects(objects, view);
  const page = Math.min(
    view.page,
    Math.max(0, Math.ceil(rows.length / size) - 1),
  );
  const start = page * size;
  // Local choices update the URL without asking the server or Fink again.
  function update(change: Partial<View>) {
    const next = serializeView(new URLSearchParams(window.location.search), {
      ...view,
      page: 0,
      ...change,
    });
    window.history.replaceState(null, "", next ? "?" + next : "/discover");
  }
  function toggleRanking() {
    if (loading) return;
    if (band) return update({ rank: null });
    const rank = view.band ?? mostCommonBand(objects);
    // The histories may already be here from an earlier press.
    if (histories) return update({ rank });
    startLoading(() => {
      if (view.rank) return router.refresh();
      const next = serializeView(new URLSearchParams(window.location.search), {
        ...view,
        rank,
        page: 0,
      });
      router.push("/discover?" + next, { scroll: false });
    });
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
  return (
    <>
      {stale && <StaleNotice subject="alerts" fetchedAt={fetchedAt} />}
      {band && loaded.stale && (
        <StaleNotice subject="readings" fetchedAt={loaded.fetchedAt} />
      )}
      {view.rank && ranking && "error" in ranking && (
        <p role="status" className="feed-note">
          We couldn’t load the readings needed to rank these objects, so the
          list is in its usual order. Try again after{" "}
          {utc(new Date(ranking.retryAt).toISOString())}.
        </p>
      )}
      <section className="card measurements" aria-labelledby="found">
        <div className="table-top">
          <h2 id="found">
            <Telescope />
            {band ? `Largest changes, ${band} filter` : range}
          </h2>
          <Pager
            page={page}
            size={size}
            total={rows.length}
            onPage={(page) => update({ page })}
          />
        </div>
        <div className="scope">
          <Link
            href={mapPath({ query })}
            prefetch={false}
            className="action all-on-map"
          >
            Show all on map
          </Link>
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
        {band && (
          <div className="scope">
            <p>
              Each object’s latest {band}-band reading is compared with{" "}
              {view.gap === "night"
                ? "its last one from an earlier night"
                : "the one before it"}
              . The biggest change comes first, up or down.
              {excluded > 0 &&
                ` ${excluded} ${excluded === 1 ? "object is" : "objects are"} left out for lack of two such readings.`}
            </p>
            {view.gap === "latest" && quick > 0 && (
              <p>
                <strong>
                  {quick} of these {ranked.length} pairs{" "}
                  {quick === 1 ? "is" : "are"} less than an hour apart,
                </strong>{" "}
                so the change may be mostly measurement noise. Compare with an
                earlier night to look past that.
              </p>
            )}
            <p>
              A large change doesn’t show what an object is or that it’s
              unusual. Brighter objects often change by more.
            </p>
          </div>
        )}
        <div className="local">
          {band ? (
            <FilterChoice
              title="Filter to rank"
              label="Filter to rank"
              counts={bands
                .filter(
                  (b) =>
                    b === band ||
                    loaded.histories.some((h) => h.last.band === b),
                )
                .map((b) => ({ band: b, count: changes(b).ranked.length }))}
              current={band}
              onPick={(rank) => update({ rank })}
            />
          ) : (
            <FilterChoice
              title="Within these results"
              label="Latest filter, within these results"
              counts={bands
                .map((b) => ({
                  band: b,
                  count: objects.filter((o) => o.latest.band === b).length,
                }))
                .filter(({ count }) => count)}
              current={view.band}
              onPick={(b) => update({ band: view.band === b ? null : b })}
            />
          )}
          {band ? (
            <label>
              Compare with
              <select
                value={view.gap}
                onChange={(e) =>
                  update({ gap: gaps.find((g) => g === e.target.value) })
                }
              >
                <option value="night">Earlier night</option>
                <option value="latest">Reading before</option>
              </select>
            </label>
          ) : (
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
          )}
          <button
            className="action"
            onClick={toggleRanking}
            aria-disabled={loading}
          >
            <ArrowDownWideNarrow size={16} />
            {loading
              ? "Loading readings…"
              : band
                ? "Stop ranking"
                : "Rank by change"}
          </button>
        </div>
        {rows.length ? (
          <div
            className="scroll"
            role="region"
            aria-label="Results table"
            tabIndex={0}
          >
            {band ? (
              <RankingTable
                rows={ranked.slice(start, start + size)}
                positions={
                  new Map(objects.map((o) => [o.objectId, o.latest.position]))
                }
                query={query}
              />
            ) : (
              <table className="found" role="table">
                <caption className="sr">
                  Objects with matching alerts. Each row shows the latest
                  matching alert.
                </caption>
                <DiscoveryHead />
                <tbody role="rowgroup">
                  {viewObjects(objects, view)
                    .slice(start, start + size)
                    .map((item) => (
                      <Row key={item.objectId} item={item} query={query} />
                    ))}
                </tbody>
              </table>
            )}
          </div>
        ) : band ? (
          <div className="none">
            <p>
              None of these objects has two {band}-band readings{" "}
              {view.gap === "night" ? "from different nights" : "to compare"}.
              Try another filter.
            </p>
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
            {band ? (
              <>
                Readings come from each object’s full history on Fink, including
                alerts outside this feed. Retrieved {utc(loaded.fetchedAt)}.
                {loaded.skipped > 0 &&
                  ` ${loaded.skipped} unusable rows were skipped.`}{" "}
                The uncertainty of a change assumes independent errors.
              </>
            ) : (
              <>
                Values come from each object’s latest matching alert. Open an
                object for all the measurements Fink returns, including alerts
                outside this feed.
              </>
            )}
          </span>
        </div>
      </section>
    </>
  );
}
