"use client";
import { useState, useMemo, useEffect } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  ArrowLeftRight,
  ChartScatter,
  History,
  Info,
  Lightbulb,
  RotateCcw,
} from "lucide-react";
import {
  groupPoints,
  mostObserved,
  latest,
  select,
  compare,
  day,
  time,
  flux,
  uncertainty,
  type Observation,
  type Point,
  type Slot,
  type Pair,
} from "@/lib/compare";
import LightCurve from "./LightCurve";
import Measurements from "./Measurements";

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

function Summary({ pair, reset }: { pair: Pair; reset: () => void }) {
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

type Props = {
  objectId: string;
  source: string;
  points: Point[];
  skipped: number;
  fetchedAt: string;
  stale?: boolean;
};
export default function Explorer({
  points,
  source,
  skipped,
  fetchedAt,
  stale = false,
}: Props) {
  const retrieved = fetchedAt.slice(0, 19).replace("T", " ") + " UTC";
  const groups = useMemo(() => groupPoints(points), [points]);
  const [band, setBand] = useState(() => mostObserved(groups).band);
  const rows = groups.find((g) => g.band === band)!.rows;
  const [pair, setPair] = useState(() => latest(rows));
  const [bars, setBars] = useState(false);
  const [page, setPage] = useState(0);
  const [next, setNext] = useState<Slot>("A");
  const [warning, setWarning] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!warning) return;
    const timer = setTimeout(() => setWarning(""), 4000);
    return () => clearTimeout(timer);
  }, [warning]);
  function reset(list: Observation[]) {
    setPair(latest(list));
    setNext("A");
    setPage(0);
    setWarning("");
    setRevision((n) => n + 1);
  }
  function pick(row: Observation, slot?: Slot) {
    if (!pair.B) return;
    const target = slot ?? next;
    const updated = select(pair, target, row);
    if (!updated || (!slot && row.id === pair[target]?.id)) {
      setWarning("Choose a different measurement to compare.");
      if (!slot) setNext(row.id === pair.A.id ? "B" : "A");
      return;
    }
    setPair(updated);
    setNext(updated.A.id === row.id ? "B" : "A");
    setWarning("");
  }
  return (
    <main className="wrap">
      {stale && (
        <p role="status" className="stale">
          <History size={18} />
          <span>
            <strong>Showing older data.</strong> We couldn’t refresh the
            measurements from Fink. These were retrieved {retrieved}.
          </span>
        </p>
      )}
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
          <div className="filters" role="group" aria-label="Telescope filter">
            <div>
              Filter <Help />
            </div>
            {groups.map((g) => (
              <button
                key={g.band}
                data-band={g.band}
                aria-pressed={g.band === band}
                aria-label={
                  g.band + " filter, " + g.rows.length + " measurements"
                }
                onClick={() => {
                  if (g.band !== band) {
                    setBand(g.band);
                    reset(g.rows);
                  }
                }}
              >
                <i />
                {g.band}
                <span>{g.rows.length}</span>
              </button>
            ))}
          </div>
          <LightCurve
            key={revision}
            rows={rows}
            pair={pair}
            pick={pick}
            bars={bars}
          />
          <div className="guide">
            <Lightbulb size={19} />
            <p>
              Each dot is one alert measurement. Above zero means more light
              than the reference image. Below zero means less.{" "}
              <strong>Tap two dots in the same filter to compare them.</strong>
            </p>
          </div>
        </section>
        <Summary pair={pair} reset={() => reset(rows)} />
      </div>
      <div role="alert" className="warning">
        {warning}
      </div>
      <Measurements {...{ rows, pair, pick, page, setPage }} />
      <footer>
        <div>
          <a href={source} target="_blank" rel="noreferrer">
            Vera C. Rubin Observatory alerts via Fink <ArrowUpRight size={15} />
          </a>
          <span>Retrieved {retrieved}</span>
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
