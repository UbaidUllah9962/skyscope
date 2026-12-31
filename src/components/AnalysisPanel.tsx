"use client";
import { useMemo, useState } from "react";
import { ChartSpline, Download, X } from "lucide-react";
import {
  assumptions,
  comparePair,
  dayRange,
  everything,
  findOutliers,
  madScale,
  outlierLimits,
  summarize,
  withinRange,
  type Range,
} from "@/lib/analysis";
import {
  day,
  flux,
  time,
  type Band,
  type groupPoints,
  type Observation,
  type Pair,
} from "@/lib/compare";
import { toCsv, toJson } from "@/lib/export";
import FilterPanels from "./FilterPanels";

type Props = {
  objectId: string;
  source: string;
  fetchedAt: string;
  stale: boolean;
  skipped: number;
  groups: ReturnType<typeof groupPoints>;
  band: Band;
  pair: Pair;
  range: Range;
  dayZero: number;
  onRange(range: Range): void;
  onClose(): void;
};
const signed = (value: number) => (value > 0 ? "+" : "") + flux(value);
const readings = (n: number) => `${n} ${n === 1 ? "reading" : "readings"}`;

function Stat({
  name,
  value,
  unit = "nJy",
  note,
}: {
  name: string;
  value: string | null;
  unit?: string;
  note?: string;
}) {
  return (
    <div className="stat">
      <dt>{name}</dt>
      <dd>
        {value === null ? "Not available" : `${value}${unit && " " + unit}`}
        {note && <small>{note}</small>}
      </dd>
    </div>
  );
}

function PairStats({ pair: { A, B }, band }: { pair: Pair; band: Band }) {
  if (!B)
    return <p>There is only one {band}-band reading, so nothing to compare.</p>;
  const { days, change, rate, error, standardized } = comparePair(A, B);
  return (
    <dl>
      <Stat
        name="Elapsed time"
        value={days.toFixed(6)}
        unit="days"
        note={days ? undefined : "Both readings have the same time."}
      />
      <Stat
        name="Change"
        value={signed(change)}
        note={`From ${flux(A.deltaNjy)} to ${flux(B.deltaNjy)} nJy.`}
      />
      <Stat
        name="Average rate"
        value={rate === null ? null : signed(rate)}
        unit="nJy per day"
        note={
          rate === null
            ? "A rate needs two different times."
            : "Between these two readings only."
        }
      />
      <Stat
        name="Estimated uncertainty of the change"
        value={error === null ? null : "±" + flux(error)}
        note={
          error === null
            ? "Both readings need an uncertainty."
            : "If their errors are independent."
        }
      />
      <Stat
        name="Standardized change"
        value={
          standardized === null
            ? null
            : (standardized > 0 ? "+" : "") +
              standardized.toFixed(2).replace("-", "−")
        }
        unit=""
        note={
          standardized === null
            ? "It needs the uncertainty of the change."
            : `The change is ${Math.abs(standardized).toFixed(1)} times its estimated uncertainty. This doesn’t prove the object varies.`
        }
      />
    </dl>
  );
}

function Summary({ rows }: { rows: Observation[] }) {
  const s = summarize(rows);
  if (!s) return <p>No readings are left in this selection.</p>;
  const one = "One reading can’t show scatter.";
  return (
    <dl>
      <Stat
        name="Readings"
        value={String(s.count)}
        unit=""
        note={`Day ${day(s.first.day)} to ${day(s.last.day)}, MJD ${time(s.first.mjdTai)} to ${time(s.last.mjdTai)} (TAI).`}
      />
      <Stat name="Median" value={flux(s.median)} />
      <Stat
        name="Lowest and highest"
        value={`${flux(s.min)} to ${flux(s.max)}`}
      />
      <Stat
        name="Range"
        value={s.range === null ? null : flux(s.range)}
        note={s.range === null ? one : undefined}
      />
      <Stat
        name="Median absolute deviation"
        value={s.mad === null ? null : flux(s.mad)}
        note={s.mad === null ? one : "The typical distance from the median."}
      />
      <Stat
        name="Weighted mean"
        value={s.weighted && flux(s.weighted.mean)}
        note={
          !s.weighted
            ? "No reading has a usable uncertainty."
            : `From ${readings(s.weighted.used)}${s.weighted.excluded ? `, leaving out ${s.weighted.excluded} without an uncertainty` : ""}. Precise readings count more. It can mislead if the brightness changed.`
        }
      />
      <Stat
        name="Data quality"
        value={`${s.missingErrors} without an uncertainty, ${s.sameTime} sharing an exact time`}
        unit=""
      />
    </dl>
  );
}

const shown = (value: number | null, dayZero: number) =>
  value === null ? "" : String(Math.round((value - dayZero) * 1e4) / 1e4);
function DayForm({
  range,
  dayZero,
  onRange,
}: Pick<Props, "range" | "dayZero" | "onRange">) {
  const [from, setFrom] = useState(shown(range.from, dayZero));
  const [to, setTo] = useState(shown(range.to, dayZero));
  const [problem, setProblem] = useState("");
  return (
    <form
      className="days"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const next = dayRange(from, to, dayZero);
        setProblem(
          next ? "" : "Enter days as numbers, with the first before the last.",
        );
        if (next) onRange(next);
      }}
    >
      <label>
        From day
        <input
          value={from}
          inputMode="decimal"
          placeholder="First"
          onChange={(e) => setFrom(e.target.value)}
        />
      </label>
      <label>
        To day
        <input
          value={to}
          inputMode="decimal"
          placeholder="Last"
          onChange={(e) => setTo(e.target.value)}
        />
      </label>
      <button className="action">Apply days</button>
      {(range.from !== null || range.to !== null) && (
        <button
          type="button"
          className="reset"
          onClick={() => onRange(everything)}
        >
          Show all days
        </button>
      )}
      <p role="alert">{problem}</p>
    </form>
  );
}

function save(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AnalysisPanel(props: Props) {
  const { objectId, groups, band, pair, range, dayZero, onRange } = props;
  const [limit, setLimit] = useState<number | null>(null);
  const [leaveOut, setLeaveOut] = useState(false);
  const rows = useMemo(
    () => withinRange(groups.find((g) => g.band === band)!.rows, range),
    [groups, band, range],
  );
  const { flagged, reason } = useMemo(
    () =>
      limit === null
        ? { flagged: [], reason: null }
        : findOutliers(rows, limit),
    [rows, limit],
  );
  const excluded = useMemo(
    () => (leaveOut ? flagged : []),
    [leaveOut, flagged],
  );
  const selected = useMemo(
    () => rows.filter((r) => !excluded.includes(r)),
    [rows, excluded],
  );
  const outside = (["A", "B"] as const).filter(
    (slot) => pair[slot] && !rows.includes(pair[slot]),
  );
  const chosen = range.from !== null || range.to !== null;

  const everyRow = () =>
    groups.flatMap((g) => g.rows).sort((a, b) => a.id - b.id);
  const file = `skyscope_${objectId}`;
  const csv = (rows: Observation[], name: string) =>
    save(
      `${file}_${name}.csv`,
      "text/csv",
      toCsv({ objectId, rows, selected, pair }),
    );

  return (
    <section
      className="card analysis"
      id="analysis"
      aria-labelledby="analysis-title"
    >
      <div className="top">
        <h2 id="analysis-title">
          <ChartSpline />
          Analysis
        </h2>
        <button className="reset" onClick={props.onClose}>
          <X size={16} />
          Close analysis
        </button>
      </div>
      <h3>Every filter over time</h3>
      <p>
        All panels use the same time and flux scales, in nJy. Drag across them
        to choose days, or type them below. The chosen days also apply to the
        statistics, the table and the downloads.
      </p>
      <FilterPanels
        {...{ groups, band, pair, flagged, range, dayZero, onRange }}
      />
      <DayForm
        key={`${range.from},${range.to}`}
        {...{ range, dayZero, onRange }}
      />
      <div className="stats">
        <section aria-labelledby="pair-stats">
          <h3 id="pair-stats">From A to B, {band} filter</h3>
          {outside.length > 0 && (
            <p className="outside" role="status">
              {outside.join(" and ")} {outside.length > 1 ? "are" : "is"}{" "}
              outside the chosen days. This comparison still uses{" "}
              {outside.length > 1 ? "them" : "it"}.
            </p>
          )}
          <PairStats pair={pair} band={band} />
        </section>
        <section aria-labelledby="summary-stats">
          <h3 id="summary-stats">
            {chosen ? "Chosen days" : "All days"}, {band} filter
          </h3>
          <Summary rows={selected} />
        </section>
      </div>
      <h3>Unusual readings</h3>
      <div className="unusual">
        <label>
          Flag readings far from the median
          <select
            value={limit ?? ""}
            onChange={(e) => {
              setLimit(e.target.value ? Number(e.target.value) : null);
              if (!e.target.value) setLeaveOut(false);
            }}
          >
            <option value="">Off</option>
            {outlierLimits.map((n) => (
              <option key={n} value={n}>
                Beyond {n} × scaled deviation
              </option>
            ))}
          </select>
        </label>
        {limit !== null && (
          <label>
            <input
              type="checkbox"
              checked={leaveOut}
              onChange={(e) => setLeaveOut(e.target.checked)}
            />
            Leave flagged readings out of the statistics
          </label>
        )}
      </div>
      {limit !== null && (
        <p role="status">
          {reason ??
            `${readings(flagged.length)} flagged out of ${rows.length}${flagged.length ? ", ringed in the chart" : ""}.${leaveOut && flagged.length ? " The statistics leave them out, but the chart and table still show them." : ""}`}{" "}
          This is only a prompt to look closer. A real change in brightness can
          be flagged too.
        </p>
      )}
      <h3>Download</h3>
      <div className="downloads">
        <button
          className="original"
          disabled={!selected.length}
          onClick={() => csv(selected, band + "_selected")}
        >
          <Download size={16} />
          Selected rows (CSV)
        </button>
        <button className="original" onClick={() => csv(everyRow(), "all")}>
          <Download size={16} />
          All returned rows (CSV)
        </button>
        <button
          className="original"
          onClick={() =>
            save(
              `${file}_${band}_analysis.json`,
              "application/json",
              toJson({
                ...props,
                rows: everyRow(),
                selected,
                limit,
                excluded,
              }),
            )
          }
        >
          <Download size={16} />
          Analysis with settings (JSON)
        </button>
      </div>
      <p>
        Selected rows are the {readings(selected.length)} behind the {band}
        -band statistics. In a spreadsheet, import the ID columns as text, or
        the last digits will be rounded.
      </p>
      <details>
        <summary>How this was calculated</summary>
        <ul>
          <li>Elapsed time is B’s time minus A’s, where A is the earlier.</li>
          <li>
            Change is B’s flux minus A’s. The rate divides it by the days.
          </li>
          <li>
            The uncertainty of the change is √(sA² + sB²), where s is each
            reading’s reported uncertainty. The standardized change divides the
            change by it.
          </li>
          <li>
            The weighted mean gives each reading a weight of 1 ÷ s². Readings
            without an uncertainty are left out of it.
          </li>
          <li>
            The scaled deviation is {madScale} times the median absolute
            deviation, which matches a standard deviation for normal scatter.
          </li>
          {assumptions.map((text) => (
            <li key={text}>{text}</li>
          ))}
          {props.skipped > 0 && (
            <li>
              {props.skipped} unusable rows from Fink were skipped before any
              calculation.
            </li>
          )}
        </ul>
      </details>
    </section>
  );
}
