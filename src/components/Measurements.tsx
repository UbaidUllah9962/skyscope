import { Table2 } from "lucide-react";
import {
  day,
  flux,
  time,
  uncertainty,
  type Band,
  type Pair,
  type Observation,
  type Slot,
} from "@/lib/compare";
import Pager from "./Pager";
const size = 25;
type Props = {
  band: Band;
  // Only the readings in the chosen days, out of the total in this filter.
  rows: Observation[];
  total: number;
  pair: Pair | null;
  pick: (row: Observation, slot: Slot) => void;
  page: number;
  setPage: (n: number) => void;
};
export default function Measurements({
  band,
  rows,
  total,
  pair,
  pick,
  page,
  setPage,
}: Props) {
  const start = page * size;
  const visible = rows
    .slice()
    .reverse()
    .slice(start, start + size);
  return (
    <section className="card measurements" aria-labelledby="measurements">
      <div className="table-top">
        <h2 id="measurements">
          <Table2 />
          Measurements <span className="count">{rows.length}</span>
        </h2>
        <Pager page={page} size={size} total={rows.length} onPage={setPage} />
      </div>
      {rows.length < total && (
        <p className="scope" role="status">
          Showing {rows.length} of {total} readings, from the days chosen in the
          analysis.
        </p>
      )}
      <div
        className="scroll"
        role="region"
        aria-label="Measurements table"
        tabIndex={0}
      >
        <table>
          <caption className="sr">
            Measurements in the {band} filter, latest first. Choose A or B to
            replace a measurement. The earlier reading is always labeled A.
          </caption>
          <thead>
            <tr>
              <th scope="col" aria-sort="descending">
                Time · MJD (TAI)
              </th>
              <th scope="col">Day</th>
              <th scope="col">Band</th>
              <th scope="col">Difference flux (nJy)</th>
              <th scope="col">Uncertainty (nJy)</th>
              <th scope="col">Compare</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr
                key={row.id}
                className={
                  row.id === pair?.A.id
                    ? "selected-A"
                    : row.id === pair?.B?.id
                      ? "selected-B"
                      : ""
                }
              >
                <th scope="row" title={String(row.mjdTai)}>
                  {time(row.mjdTai)}
                </th>
                <td>{day(row.day)}</td>
                <td>
                  <span className="band" data-band={row.band}>
                    <i />
                    {row.band}
                  </span>
                </td>
                <td>{flux(row.deltaNjy)}</td>
                <td>{uncertainty(row.errorNjy)}</td>
                <td>
                  {(["A", "B"] as const).map((slot) => (
                    <button
                      className={"choose " + slot}
                      key={slot}
                      aria-pressed={pair?.[slot]?.id === row.id}
                      aria-label={"Select day " + day(row.day) + " as " + slot}
                      disabled={total < 2}
                      onClick={() => pick(row, slot)}
                    >
                      {slot}
                    </button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="table-bottom">
        <div className="selected-summary">
          {pair && (
            <>
              <span className="A">A</span> Day {day(pair.A.day)}
            </>
          )}
          {pair?.B && (
            <>
              <span className="B">B</span> Day {day(pair.B.day)}
            </>
          )}
        </div>
        <span>
          Day is measured from the first observation across all filters.
        </span>
      </div>
    </section>
  );
}
