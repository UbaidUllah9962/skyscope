import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { Band } from "@/lib/compare";
import type { FeedQuery, Position } from "@/lib/discovery";
import { sourceUrl } from "@/lib/object-id";
import { mapPath } from "@/lib/sky";

export function ResultsHead({ headings }: { headings: string[] }) {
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

// On a phone each cell shows its heading, because the head is hidden there.
export function ResultsRow({
  headings,
  objectId,
  cells,
}: {
  headings: string[];
  objectId: string;
  cells: ReactNode[];
}) {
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

export const BandName = ({ band }: { band: Band }) => (
  <span className="band" data-band={band}>
    <i />
    {band}
  </span>
);

export function OpenLinks({
  objectId,
  position,
  query,
  curve,
}: {
  objectId: string;
  position: Position | null;
  query: FeedQuery;
  curve: string;
}) {
  return (
    <span className="row-links">
      <Link
        href={curve}
        prefetch={false}
        aria-label={"View light curve of " + objectId}
      >
        Light curve
      </Link>
      {position && (
        <Link
          href={mapPath({ query, objectId })}
          prefetch={false}
          aria-label={"Locate on map, object " + objectId}
        >
          Map
        </Link>
      )}
      <a
        href={sourceUrl(objectId)}
        target="_blank"
        rel="noreferrer"
        aria-label={"View on Fink, object " + objectId}
      >
        Fink <ArrowUpRight size={14} />
      </a>
    </span>
  );
}
