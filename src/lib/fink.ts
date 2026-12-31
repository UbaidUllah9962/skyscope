import { createArchive, fink, finite, parseRows } from "./archive";
import { bands, type Point } from "./compare";
import { readPosition, type Position } from "./discovery";
import { exampleId, parseObjectId } from "./object-id";

export function normalize(input: unknown) {
  if (!Array.isArray(input)) throw new Error("Unexpected Fink response");
  const points: Point[] = [];
  let position: Position | null = null,
    positionTime = -Infinity;
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const mjdTai = row["r:midpointMjdTai"],
      deltaNjy = row["r:psfFlux"],
      error = row["r:psfFluxErr"],
      sourceId = row["r:diaSourceId"];
    const band = bands.find((b) => b === row["r:band"]);
    if (!band || !finite(mjdTai) || !finite(deltaNjy)) continue;
    const place = readPosition(row);
    if (place && mjdTai > positionTime) {
      position = place;
      positionTime = mjdTai;
    }
    points.push({
      band,
      mjdTai,
      deltaNjy,
      errorNjy: finite(error) && error > 0 ? error : null,
      sourceId: typeof sourceId === "string" ? parseObjectId(sourceId) : null,
    });
  }
  if (input.length && !points.length) throw new Error("No usable rows");
  points.sort((a, b) => a.mjdTai - b.mjdTai);
  return { points, position, skipped: input.length - points.length };
}

// Callers validate the object ID with parseObjectId first.
export const createLoader = (
  ttl = 900000,
  limit = 50,
  provider = { cooldown: 0 },
) =>
  createArchive({
    path: "/sources",
    body: (objectId: string) => ({
      diaObjectId: objectId,
      columns:
        "r:diaSourceId,r:midpointMjdTai,r:band,r:psfFlux,r:psfFluxErr,r:ra,r:dec",
      "output-format": "json",
    }),
    read: (text, objectId) => ({ ...normalize(parseRows(text)), objectId }),
    ttl,
    limit,
    provider,
  });
export const loadObject = createLoader(
  process.env.NODE_ENV === "production" ? 900000 : 0,
  50,
  fink,
);
export const loadExample = () => loadObject(exampleId);
