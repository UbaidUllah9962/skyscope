import { finite, parseRows } from "./archive";
import {
  bands,
  time,
  type Band,
  type groupPoints,
  type Observation,
} from "./compare";
import { parseObjectId } from "./object-id";

// Rubin also measures the light at an object's fixed position in images where
// nothing was detected. These values can differ from the alert reading of the
// same moment, so they stay a separate series and are never compared with it.
export type ForcedReading = {
  forcedId: string | null;
  band: Band;
  mjdTai: number;
  deltaNjy: number;
  errorNjy: number | null;
};
export type ForcedRow = ForcedReading & {
  id: number;
  day: number;
  // The alert reading from the same moment, if there is one.
  alert: Observation | null;
  weak: boolean;
};
export type ForcedData = {
  readings: ForcedReading[];
  skipped: number;
  withdrawn: number;
};

// Smaller than this many uncertainties can mean that nothing changed.
export const weakLimit = 3;

export const forcedPath = (objectId: string) => "/api/forced/" + objectId;
// Callers validate the object ID with parseObjectId first.
export const forcedBody = (objectId: string) => ({
  diaObjectId: objectId,
  columns:
    "r:diaForcedSourceId,r:midpointMjdTai,r:band,r:psfFlux,r:psfFluxErr,r:timeWithdrawnMjdTai",
  "output-format": "json",
});

export function readForced(text: string): ForcedData {
  const input = parseRows(text);
  if (!Array.isArray(input)) throw new Error("Unexpected Fink response");
  const readings: ForcedReading[] = [];
  const seen = new Set<string>();
  let skipped = 0,
    withdrawn = 0;
  for (const item of input) {
    const row = (item ?? {}) as Record<string, unknown>;
    const mjdTai = row["r:midpointMjdTai"],
      deltaNjy = row["r:psfFlux"],
      error = row["r:psfFluxErr"],
      id = row["r:diaForcedSourceId"];
    const band = bands.find((b) => b === row["r:band"]);
    if (!band || !finite(mjdTai) || !finite(deltaNjy)) {
      skipped++;
      continue;
    }
    // Rubin sets this time when it takes a reading back.
    if (finite(row["r:timeWithdrawnMjdTai"])) {
      withdrawn++;
      continue;
    }
    const forcedId = typeof id === "string" ? parseObjectId(id) : null;
    if (forcedId && seen.has(forcedId)) continue;
    if (forcedId) seen.add(forcedId);
    readings.push({
      forcedId,
      band,
      mjdTai,
      deltaNjy,
      errorNjy: finite(error) && error > 0 ? error : null,
    });
  }
  if (input.length && skipped === input.length)
    throw new Error("No usable rows");
  readings.sort((a, b) => a.mjdTai - b.mjdTai);
  return { readings, skipped, withdrawn };
}

// Expects the alert readings of the same filter. Day zero stays the first alert.
export function forcedInBand(
  readings: ForcedReading[],
  band: Band,
  alerts: Observation[],
  dayZero: number,
): ForcedRow[] {
  const moments = new Map(alerts.map((a) => [time(a.mjdTai), a]));
  return readings
    .filter((r) => r.band === band)
    .map((r, id) => ({
      ...r,
      id,
      day: r.mjdTai - dayZero,
      alert: moments.get(time(r.mjdTai)) ?? null,
      weak:
        r.errorNjy !== null && Math.abs(r.deltaNjy) < weakLimit * r.errorNjy,
    }));
}

const columns = [
  "object_id",
  "forced_source_id",
  "band",
  "mjd_tai",
  "day",
  "forced_psf_flux_njy",
  "forced_psf_flux_err_njy",
  "alert_source_id",
];
export function forcedCsv(
  objectId: string,
  readings: ForcedReading[],
  groups: ReturnType<typeof groupPoints>,
  dayZero: number,
) {
  const lines = bands.flatMap((band) =>
    forcedInBand(
      readings,
      band,
      groups.find((g) => g.band === band)?.rows ?? [],
      dayZero,
    ),
  );
  lines.sort((a, b) => a.mjdTai - b.mjdTai);
  return [
    columns.join(","),
    ...lines.map((r) =>
      [
        objectId,
        r.forcedId,
        r.band,
        r.mjdTai,
        r.day,
        r.deltaNjy,
        r.errorNjy,
        r.alert?.sourceId,
      ]
        .map((value) => value ?? "")
        .join(","),
    ),
    "",
  ].join("\r\n");
}
