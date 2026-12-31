"use client";
import { useState, useMemo, useEffect, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowDownRight,
  ArrowUpRight,
  ArrowLeftRight,
  ChartScatter,
  ChartSpline,
  Images,
  Info,
  Lightbulb,
  RotateCcw,
} from "lucide-react";
import {
  groupPoints,
  latest,
  order,
  select,
  compare,
  day,
  time,
  flux,
  uncertainty,
  type Band,
  type Observation,
  type Point,
  type Slot,
  type Pair,
} from "@/lib/compare";
import { everything, withinRange, type Range } from "@/lib/analysis";
import {
  parseState,
  resolveState,
  serializeState,
  type View,
} from "@/lib/explorer-state";
import { forcedInBand, type ForcedRow } from "@/lib/forced";
import AnalysisPanel from "./AnalysisPanel";
import ForcedPanel from "./ForcedPanel";
import { useForced } from "./useForced";
import ImageComparison from "./ImageComparison";
import LightCurve from "./LightCurve";
import Measurements from "./Measurements";
import StaleNotice, { utc } from "./StaleNotice";

function Reading({ slot, row }: { slot: Slot; row: Observation }) {
  return (
    <div className="reading">
      <div className="read-heading">
        <span className={"badge " + slot}>{slot}</span>
        <strong>Day {day(row.day)}</strong>
      </div>
      <div className="value">
        {flux(row.deltaNjy)} <span>nJy</span>{" "}
        <small>{uncertainty(row.errorNjy)}</small>
      </div>
      <div className="mjd">{time(row.mjdTai)} MJD (TAI)</div>
    </div>
  );
}

function Summary({
  pair,
  reset,
  view,
  onView,
}: {
  pair: Pair;
  reset: () => void;
  view: View;
  onView: (view: View) => void;
}) {
  const { A, B } = pair;
  const result = B && compare(A, B);
  const direction = result && result.change < 0 ? "lower" : "higher";
  const Icon = direction === "lower" ? ArrowDownRight : ArrowUpRight;
  return (
    <section className="card comparison" aria-labelledby="compare">
      <div className="top">
        <h2 id="compare">
          <ArrowLeftRight />
          Comparison
        </h2>
        {B && (
          <button
            onClick={reset}
            className="reset"
            title="Restore the latest two measurements"
          >
            <RotateCcw size={15} />
            Reset
          </button>
        )}
      </div>
      <div aria-live="polite" aria-atomic="true" className="results">
        <Reading slot="A" row={A} />
        {B && <Reading slot="B" row={B} />}
        {B && result ? (
          <div className="difference">
            <h3>Change in brightness</h3>
            <div className="delta">
              {result.change !== 0 && <Icon />}
              {result.change > 0 ? "+" : ""}
              {flux(result.change)} <span>nJy</span>
            </div>
            <p>
              {result.change === 0 ? (
                "Both reported values are the same."
              ) : (
                <>
                  {result.days > 0 && (
                    <>
                      <strong>
                        {result.days < 0.005
                          ? "Less than 0.01"
                          : day(result.days)}{" "}
                        days
                      </strong>{" "}
                      later, the
                    </>
                  )}
                  {result.days === 0 && "The"} second {A.band}-band measurement
                  was <strong>{direction}</strong>.
                </>
              )}
              {result.change === 0 && <> {day(result.days)} days apart.</>}
              {result.days === 0 &&
                result.change !== 0 &&
                " Both have the same timestamp."}
              {A.deltaNjy > 0 && B.deltaNjy > 0
                ? " Both were above the reference."
                : A.deltaNjy < 0 && B.deltaNjy < 0
                  ? " Both were below the reference."
                  : ""}
            </p>
          </div>
        ) : (
          <p>We need a second measurement in this filter to compare.</p>
        )}
        {B && result?.change !== 0 && (
          <p className="caveat">
            <Info size={16} />
            These two readings alone can’t tell us what caused the difference.
          </p>
        )}
      </div>
      <div className="views">
        <button
          className="action"
          data-view="images"
          aria-expanded={view === "images"}
          onClick={() => onView(view === "images" ? null : "images")}
        >
          <Images size={17} />
          Inspect images
        </button>
        <button
          className="action"
          data-view="analysis"
          aria-expanded={view === "analysis"}
          onClick={() => onView(view === "analysis" ? null : "analysis")}
        >
          <ChartSpline size={17} />
          Analyze
        </button>
      </div>
    </section>
  );
}

function MissingPair({
  problem,
  canPick,
  reset,
}: {
  problem: string | null;
  canPick: boolean;
  reset: () => void;
}) {
  return (
    <section className="card comparison" aria-labelledby="compare">
      <h2 id="compare">
        <ArrowLeftRight />
        Comparison
      </h2>
      <div className="missing" role="status">
        <strong>We can’t show the shared comparison.</strong>
        <p>{problem}</p>
        {canPick && (
          <p>
            You can also choose any measurement to compare it with the latest
            one.
          </p>
        )}
      </div>
      <button className="action" onClick={reset}>
        Use latest pair
      </button>
    </section>
  );
}

function Help() {
  const [open, setOpen] = useState(false);
  return (
    <div className="help">
      <button
        className="icon"
        aria-label="What is a filter?"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
      >
        <Info size={15} />
      </button>
      {open && (
        <div className="tip">
          Each band is a telescope filter that lets through a particular range
          of wavelengths. The number beside it counts usable measurements.
        </div>
      )}
    </div>
  );
}

// One shared list, so the chart isn’t redrawn for a new empty one.
const noForced: ForcedRow[] = [];
type Props = {
  objectId: string;
  source: string;
  points: Point[];
  skipped: number;
  fetchedAt: string;
  stale?: boolean;
};
export default function Explorer({
  objectId,
  points,
  source,
  skipped,
  fetchedAt,
  stale = false,
}: Props) {
  const groups = useMemo(() => groupPoints(points), [points]);
  const search = useSearchParams();
  const [{ band, pair, problem }, setChoice] = useState(() =>
    resolveState(groups, parseState(search)),
  );
  const rows = groups.find((g) => g.band === band)!.rows;
  const [view, setView] = useState(() => parseState(search).view);
  const [range, setRange] = useState(() => parseState(search).range);
  const viewRef = useRef<HTMLDivElement>(null);
  const [bars, setBars] = useState(false);
  const [withForced, setWithForced] = useState(() => parseState(search).forced);
  const forced = useForced(objectId, withForced);
  const forcedRows = useMemo(
    () =>
      forced.status === "ready"
        ? forcedInBand(forced.data.readings, band, rows, points[0].mjdTai)
        : noForced,
    // The saved answer keeps its identity, unlike the state around it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [forced.status === "ready" && forced.data, band, rows, points],
  );
  const [page, setPage] = useState(0);
  const [next, setNext] = useState<Slot>("A");
  const [warning, setWarning] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!warning) return;
    const timer = setTimeout(() => setWarning(""), 4000);
    return () => clearTimeout(timer);
  }, [warning]);
  // The URL records the selection for sharing without asking the server again.
  const written = useRef(search.toString());
  function share(band: Band, pair?: Pair) {
    written.current = serializeState(band, pair, {
      view,
      range,
      forced: withForced,
    });
    window.history.replaceState(null, "", "?" + written.current);
  }
  // Change only the open section and its days, and keep the selection as it is.
  function shareView(view: View, { from, to }: Range) {
    const query = new URLSearchParams(window.location.search);
    const set = (name: string, value: string | number | null) =>
      value === null ? query.delete(name) : query.set(name, String(value));
    set("view", view);
    set("from", from);
    set("to", to);
    written.current = query.toString();
    window.history.replaceState(
      null,
      "",
      window.location.pathname + (query.size ? "?" + query : ""),
    );
  }
  function toggleForced() {
    setWithForced(!withForced);
    const query = new URLSearchParams(window.location.search);
    if (withForced) query.delete("forced");
    else query.set("forced", "1");
    written.current = query.toString();
    window.history.replaceState(
      null,
      "",
      window.location.pathname + (query.size ? "?" + query : ""),
    );
  }
  function openView(next: View) {
    const closed = view;
    setView(next);
    setRange(everything);
    setPage(0);
    shareView(next, everything);
    // Wait until the section is there, or gone.
    requestAnimationFrame(() => {
      if (next) viewRef.current?.scrollIntoView({ block: "start" });
      else
        document.querySelector<HTMLElement>(`[data-view="${closed}"]`)?.focus();
    });
  }
  function chooseRange(range: Range) {
    setRange(range);
    setPage(0);
    shareView("analysis", range);
  }
  function show(choice: ReturnType<typeof resolveState>) {
    setChoice(choice);
    setNext("A");
    setPage(0);
    setWarning("");
    setRevision((n) => n + 1);
  }
  function reset(band: Band, list: Observation[]) {
    show({ band, pair: latest(list), problem: null });
    share(band);
  }
  // Follow links that change only the query, such as SkyScope on the example.
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (query.toString() === written.current) return;
    written.current = query.toString();
    const state = parseState(query);
    setView(state.view);
    setRange(state.range);
    setWithForced(state.forced);
    show(resolveState(groups, state));
  }, [search, groups]);
  function pick(row: Observation, slot?: Slot) {
    if (rows.length < 2) return;
    if (!pair) {
      const partner = rows.at(-1) === row ? rows.at(-2)! : rows.at(-1)!;
      const started = order(row, partner);
      setChoice({ band, pair: started, problem: null });
      setNext(started.A === row ? "B" : "A");
      share(band, started);
      return;
    }
    const target = slot ?? next;
    const updated = select(pair, target, row);
    if (!updated || (!slot && row.id === pair[target]?.id)) {
      setWarning("Choose a different measurement to compare.");
      if (!slot) setNext(row.id === pair.A.id ? "B" : "A");
      return;
    }
    setChoice({ band, pair: updated, problem: null });
    share(band, updated);
    setNext(updated.A.id === row.id ? "B" : "A");
    setWarning("");
  }
  return (
    <main id="main" className="wrap">
      {stale && <StaleNotice subject="measurements" fetchedAt={fetchedAt} />}
      {skipped > 0 && (
        <p role="status">
          {skipped} unusable {skipped === 1 ? "row was" : "rows were"} skipped.
        </p>
      )}
      <div className="dashboard">
        <section className="card curve" aria-labelledby="chart-heading">
          <div className="top">
            <h2 id="chart-heading">
              <ChartScatter />
              Brightness over time
            </h2>
            <div className="toggles">
              <button
                role="switch"
                aria-checked={withForced}
                className="toggle"
                onClick={toggleForced}
              >
                <span />
                Forced readings
              </button>
              <button
                role="switch"
                aria-checked={bars}
                className="toggle"
                onClick={() => setBars(!bars)}
              >
                <span />
                Error bars
              </button>
            </div>
          </div>
          <div className="filters" role="group" aria-label="Telescope filter">
            <div>
              Filter <Help />
            </div>
            {groups.map((g) => (
              <button
                key={g.band}
                data-band={g.band}
                aria-pressed={g.band === band}
                aria-label={`${g.band} ${g.rows.length} measurements`}
                onClick={() => {
                  if (g.band !== band) reset(g.band, g.rows);
                }}
              >
                <i />
                {g.band} <span>{g.rows.length}</span>
              </button>
            ))}
          </div>
          <LightCurve
            key={revision}
            rows={rows}
            pair={pair}
            pick={pick}
            bars={bars}
            forced={forcedRows}
          />
          <div role="status" className="forced-status">
            {forced.status === "loading" && <p>Loading forced readings…</p>}
            {forced.status === "ready" && (
              <p>
                <i className="mark" /> Alert reading{" "}
                <i className="mark hollow" /> Forced reading,{" "}
                {forcedRows.length} in this filter. See the{" "}
                <a href="#forced">table below</a>.
              </p>
            )}
            {forced.status === "failed" && (
              <p>
                We couldn’t load the forced readings. The alert readings are not
                affected.{" "}
                {forced.retryAt !== null &&
                  `Try again after ${utc(new Date(forced.retryAt).toISOString())}. `}
                <button className="retry" onClick={forced.retry}>
                  Retry
                </button>
              </p>
            )}
          </div>
          <div className="guide">
            <Lightbulb size={19} />
            <p>
              Each {withForced && "filled "}dot is one alert measurement. Above
              zero means more light than the reference image. Below zero means
              less.{" "}
              <strong>Tap two dots in the same filter to compare them.</strong>
            </p>
          </div>
        </section>
        {pair ? (
          <Summary
            pair={pair}
            reset={() => reset(band, rows)}
            view={view}
            onView={openView}
          />
        ) : (
          <MissingPair
            problem={problem}
            canPick={rows.length > 1}
            reset={() => reset(band, rows)}
          />
        )}
      </div>
      <div role="alert" className="warning">
        {warning}
      </div>
      <div ref={viewRef} className="view">
        {view === "images" && pair && (
          <ImageComparison
            pair={pair}
            band={band}
            objectId={objectId}
            onClose={() => openView(null)}
          />
        )}
        {view === "analysis" && pair && (
          <AnalysisPanel
            {...{ objectId, source, fetchedAt, stale, skipped, groups, band }}
            pair={pair}
            range={range}
            dayZero={points[0].mjdTai}
            onRange={chooseRange}
            onClose={() => openView(null)}
          />
        )}
      </div>
      <Measurements
        {...{ band, pair, pick, page, setPage }}
        rows={withinRange(rows, range)}
        total={rows.length}
      />
      {forced.status === "ready" && (
        <ForcedPanel
          key={band}
          {...{ objectId, band, groups }}
          rows={forcedRows}
          data={forced.data}
          dayZero={points[0].mjdTai}
        />
      )}
      <footer>
        <div>
          <a href={source} target="_blank" rel="noreferrer">
            Vera C. Rubin Observatory alerts via Fink <ArrowUpRight size={15} />
          </a>
          <Link href="/about" prefetch={false}>
            About the data
          </Link>
          <span>Retrieved {utc(fetchedAt)}</span>
        </div>
        <p>
          Alert coverage may be incomplete. A gap means this query returned no
          measurements there. It doesn’t tell us whether brightness stayed
          steady or whether the telescope was observing.
        </p>
        <p>
          Difference flux measures light relative to a reference image in
          nanojanskys (nJy). Negative values mean less light than in the
          reference image.
        </p>
      </footer>
    </main>
  );
}
