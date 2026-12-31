import {
  assumptions,
  calculationVersion,
  comparePair,
  madScale,
  summarize,
  type Range,
} from "./analysis";
import type { Band, Observation, Pair } from "./compare";

type Rows = {
  objectId: string;
  rows: Observation[];
  // The rows behind the displayed summary.
  selected: Observation[];
  pair: Pair;
};
const columns = [
  "object_id",
  "source_id",
  "band",
  "mjd_tai",
  "day",
  "psf_flux_njy",
  "psf_flux_err_njy",
  "selection",
] as const;
type Row = Record<(typeof columns)[number], string | number | null>;

// Values keep full precision. Selection is empty, or any of selected, A and B.
function records({ objectId, rows, selected, pair }: Rows): Row[] {
  const chosen = new Set(selected.map((r) => r.id));
  return rows.map((r) => ({
    object_id: objectId,
    source_id: r.sourceId,
    band: r.band,
    mjd_tai: r.mjdTai,
    day: r.day,
    psf_flux_njy: r.deltaNjy,
    psf_flux_err_njy: r.errorNjy,
    selection: [
      chosen.has(r.id) && "selected",
      r.id === pair.A.id && "A",
      r.id === pair.B?.id && "B",
    ]
      .filter(Boolean)
      .join(";"),
  }));
}

export function toCsv(input: Rows) {
  const lines = records(input).map((row) =>
    columns.map((c) => row[c] ?? "").join(","),
  );
  return [columns.join(","), ...lines, ""].join("\r\n");
}

export function toJson(
  input: Rows & {
    band: Band;
    source: string;
    fetchedAt: string;
    stale: boolean;
    skipped: number;
    range: Range;
    // The outlier limit in use, or null when that check is off.
    limit: number | null;
    // Flagged readings left out of the summary.
    excluded: Observation[];
  },
) {
  const { objectId, pair, selected, band, limit, excluded } = input;
  const summary = summarize(selected);
  return JSON.stringify(
    {
      format: "skyscope-analysis",
      calculation_version: calculationVersion,
      object_id: objectId,
      source_url: input.source,
      query: { provider: "Fink", endpoint: "/sources", diaObjectId: objectId },
      retrieved_at: input.fetchedAt,
      older_data: input.stale,
      time_scale: "MJD (TAI)",
      flux_unit: "nJy",
      filter: band,
      mjd_tai_range: input.range,
      exclusions: {
        unusable_rows_skipped: input.skipped,
        outliers: limit && {
          limit_in_scaled_mad: limit,
          mad_scale: madScale,
          source_ids: excluded.map((r) => r.sourceId),
          mjd_tai: excluded.map((r) => r.mjdTai),
        },
      },
      assumptions,
      comparison: pair.B
        ? {
            a: pair.A.sourceId,
            b: pair.B.sourceId,
            ...comparePair(pair.A, pair.B),
          }
        : null,
      summary: summary && {
        ...summary,
        first: summary.first.mjdTai,
        last: summary.last.mjdTai,
      },
      rows: records(input),
    },
    null,
    2,
  );
}
