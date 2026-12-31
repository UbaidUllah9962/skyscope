import { useState } from "react";
import { Crosshair, Download } from "lucide-react";
import type { Loaded } from "@/lib/archive";
import {
  day,
  flux,
  time,
  uncertainty,
  type Band,
  type groupPoints,
} from "@/lib/compare";
import {
  forcedCsv,
  weakLimit,
  type ForcedData,
  type ForcedRow,
} from "@/lib/forced";
import { save } from "@/lib/save";
import Pager from "./Pager";
import StaleNotice, { utc } from "./StaleNotice";

const size = 25;
const ratio = (row: ForcedRow) =>
  row.errorNjy === null
    ? "Not available"
    : (Math.abs(row.deltaNjy) / row.errorNjy).toFixed(1);

// The parent gives this a key, so another filter starts at its first page.
export default function ForcedPanel({
  objectId,
  band,
  rows,
  data,
  groups,
  dayZero,
}: {
  objectId: string;
  band: Band;
  rows: ForcedRow[];
  data: Loaded<ForcedData>;
  groups: ReturnType<typeof groupPoints>;
  dayZero: number;
}) {
  const [page, setPage] = useState(0);
  const start = page * size;
  const alone = rows.filter((r) => !r.alert).length;
  const weak = rows.filter((r) => r.weak).length;
  const { readings, skipped, withdrawn, fetchedAt } = data;
  return (
    <>
      {data.stale && (
        <StaleNotice subject="forced readings" fetchedAt={fetchedAt} />
      )}
      <section className="card measurements" aria-labelledby="forced">
        <div className="table-top">
          <h2 id="forced">
            <Crosshair />
            Forced readings <span className="count">{rows.length}</span>
          </h2>
          <Pager page={page} size={size} total={rows.length} onPage={setPage} />
        </div>
        <div className="scope forced-notes">
          <p>
            A forced reading measures the light at this object’s fixed position,
            whether or not anything was detected there in that image.
            {rows.length > 0 && (
              <>
                {" "}
                <strong>
                  {alone} of these {rows.length}
                </strong>{" "}
                {alone === 1 ? "comes" : "come"} from a moment without an alert
                reading.
              </>
            )}
          </p>
          <p>
            It’s a separate measurement, so it can differ from the alert reading
            of the same moment. SkyScope never uses it for A and B, the
            statistics or the ranking.
          </p>
          {weak > 0 && (
            <p>
              {weak} {weak === 1 ? "is" : "are"} smaller than {weakLimit} times{" "}
              {weak === 1 ? "its" : "their"} uncertainty, which can mean that
              nothing had changed.
            </p>
          )}
          <p>
            Fink has none from before February 17, 2026.
            {withdrawn > 0 && ` ${withdrawn} withdrawn by Rubin left out.`}
            {skipped > 0 && ` ${skipped} unusable rows skipped.`} Retrieved{" "}
            {utc(fetchedAt)}.
          </p>
        </div>
        {rows.length ? (
          <div
            className="scroll"
            role="region"
            aria-label="Forced readings table"
            tabIndex={0}
          >
            <table>
              <caption className="sr">
                Forced readings in the {band} filter, latest first.
              </caption>
              <thead>
                <tr>
                  <th scope="col" aria-sort="descending">
                    Time · MJD (TAI)
                  </th>
                  <th scope="col">Day</th>
                  <th scope="col">Forced flux (nJy)</th>
                  <th scope="col">Uncertainty (nJy)</th>
                  <th scope="col">Size ÷ uncertainty</th>
                  <th scope="col">Alert flux then (nJy)</th>
                </tr>
              </thead>
              <tbody>
                {rows
                  .toReversed()
                  .slice(start, start + size)
                  .map((row) => (
                    <tr key={row.id}>
                      <th scope="row" title={String(row.mjdTai)}>
                        {time(row.mjdTai)}
                      </th>
                      <td>{day(row.day).replace("-", "−")}</td>
                      <td>{flux(row.deltaNjy)}</td>
                      <td>{uncertainty(row.errorNjy)}</td>
                      <td>{ratio(row)}</td>
                      <td>{row.alert ? flux(row.alert.deltaNjy) : "None"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="none">
            <p>
              {readings.length
                ? `Fink returned no forced readings in the ${band} filter.`
                : "Fink returned no forced readings for this object. A new object may not have any yet."}
            </p>
          </div>
        )}
        <div className="table-bottom">
          <button
            className="original"
            disabled={!readings.length}
            onClick={() =>
              save(
                `skyscope_${objectId}_forced.csv`,
                "text/csv",
                forcedCsv(objectId, readings, groups, dayZero),
              )
            }
          >
            <Download size={16} />
            All forced readings (CSV)
          </button>
          <span>In a spreadsheet, import the ID columns as text.</span>
        </div>
      </section>
    </>
  );
}
