import { flux, time, uncertainty, type Point } from "@/lib/compare";
import type { FeedQuery, Position } from "@/lib/discovery";
import { elapsed, pairPath, type Ranked } from "@/lib/ranking";
import { OpenLinks, ResultsHead, ResultsRow } from "./ResultsTable";

const headings = [
  "Object",
  "Change (nJy)",
  "Time between",
  "Earlier flux (nJy)",
  "Later flux (nJy)",
  "Later time · MJD (TAI)",
  "Open",
];
const Value = ({ text, error }: { text: string; error: number | null }) => (
  <span>
    {text} <small>{uncertainty(error)}</small>
  </span>
);
const reading = ({ deltaNjy, errorNjy }: Point) => (
  <Value text={flux(deltaNjy)} error={errorNjy} />
);

export default function RankingTable({
  rows,
  positions,
  query,
}: {
  rows: Ranked[];
  positions: Map<string, Position | null>;
  query: FeedQuery;
}) {
  return (
    <table className="found ranking" role="table">
      <caption className="sr">
        Objects ordered by the size of their change in one filter, largest
        first.
      </caption>
      <ResultsHead headings={headings} />
      <tbody role="rowgroup">
        {rows.map((row) => (
          <ResultsRow
            key={row.objectId}
            headings={headings}
            objectId={row.objectId}
            cells={[
              <Value
                key="change"
                text={(row.change > 0 ? "+" : "") + flux(row.change)}
                error={row.error}
              />,
              elapsed(row.days),
              reading(row.a),
              reading(row.b),
              time(row.b.mjdTai),
              <OpenLinks
                key="links"
                objectId={row.objectId}
                position={positions.get(row.objectId) ?? null}
                query={query}
                curve={pairPath(row)}
              />,
            ]}
          />
        ))}
      </tbody>
    </table>
  );
}
