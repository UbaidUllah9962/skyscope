import { parseRows } from "./archive";
import {
  normalizeAlerts,
  parseQuery,
  type Alert,
  type FeedQuery,
  type Position,
} from "./discovery";
import { parseObjectId } from "./object-id";

export type Region = Position & { radiusArcsec: number };
export type MapObject = {
  latest: Alert;
  // Distance from the center of the search, when there was one.
  separationArcsec: number | null;
};
export type MapRequest =
  | { kind: "start" }
  | { kind: "region"; region: Region }
  | { kind: "feed"; query: FeedQuery }
  | { kind: "object"; objectId: string }
  | { kind: "problem"; problem: string };

export const defaultRadius = 60;
export const maxRadius = 600;
export const exampleRegion: Region = {
  raDeg: 8.986275,
  decDeg: -42.709834,
  radiusArcsec: defaultRadius,
};

const radians = Math.PI / 180;
// The haversine form stays accurate for the tiny angles used here.
export function separationArcsec(a: Position, b: Position) {
  const dRa = Math.sin(((b.raDeg - a.raDeg) * radians) / 2),
    dDec = Math.sin(((b.decDeg - a.decDeg) * radians) / 2);
  const h =
    dDec ** 2 +
    Math.cos(a.decDeg * radians) * Math.cos(b.decDeg * radians) * dRa ** 2;
  return (2 * Math.asin(Math.min(1, Math.sqrt(h))) * 3600) / radians;
}

// Six decimals of a degree is finer than 0.004 arcseconds.
export function roundPosition({ raDeg, decDeg }: Position): Position {
  const round = (x: number) => Math.round(x * 1e6) / 1e6 + 0;
  return {
    raDeg: round(((raDeg % 360) + 360) % 360) % 360,
    decDeg: round(decDeg),
  };
}

function decimal(value: string) {
  // This site prints negative numbers with a true minus sign.
  const text = value.replace("−", "-");
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
}
// Plain decimals, because String() writes tiny numbers as 1e-7.
const plain = (value: number) =>
  String(value).includes("e")
    ? value.toFixed(20).replace(/\.?0+$/, "")
    : String(value);

type RawParams = Record<string, string | string[] | undefined>;
export function parseMap(params: RawParams): MapRequest {
  const text = (name: string) => {
    const value = params[name];
    return (Array.isArray(value) ? value[0] : value)?.trim();
  };
  const ra = text("ra"),
    dec = text("dec"),
    object = text("object");
  if (ra !== undefined || dec !== undefined) {
    const region = {
      raDeg: decimal(ra ?? "") + 0,
      decDeg: decimal(dec ?? "") + 0,
      radiusArcsec: decimal(text("radiusArcsec") || String(defaultRadius)),
    };
    // Written so that NaN fails too.
    const problem = !(region.raDeg >= 0 && region.raDeg < 360)
      ? "Enter a right ascension from 0 up to, but not including, 360 degrees."
      : !(Math.abs(region.decDeg) <= 90)
        ? "Enter a declination from −90 to 90 degrees."
        : !(region.radiusArcsec > 0 && region.radiusArcsec <= maxRadius)
          ? `Enter a radius above 0 and up to ${maxRadius} arcseconds.`
          : null;
    return problem ? { kind: "problem", problem } : { kind: "region", region };
  }
  if (text("tag") !== undefined) {
    const { query, problem } = parseQuery(params);
    return problem ? { kind: "problem", problem } : { kind: "feed", query };
  }
  if (object) {
    const objectId = parseObjectId(object);
    return objectId
      ? { kind: "object", objectId }
      : { kind: "problem", problem: "That isn’t a valid Rubin object ID." };
  }
  return { kind: "start" };
}

export function mapPath({
  region,
  query,
  objectId,
}: {
  region?: Region;
  query?: FeedQuery;
  objectId?: string | null;
}) {
  const params = new URLSearchParams();
  if (region) {
    params.set("ra", plain(region.raDeg));
    params.set("dec", plain(region.decDeg));
    params.set("radiusArcsec", plain(region.radiusArcsec));
  } else if (query) {
    params.set("tag", query.tag);
    params.set("n", String(query.n));
    if (query.from) params.set("from", query.from);
    if (query.to) params.set("to", query.to);
  }
  if (objectId) params.set("object", objectId);
  return "/map" + (params.size ? "?" + params : "");
}

// Fink returns the latest alert of every object in the circle. Its own row
// limit is not applied exactly, so none is sent.
export const regionBody = ({ raDeg, decDeg, radiusArcsec }: Region) => ({
  ra: plain(raDeg),
  dec: plain(decDeg),
  radius: plain(radiusArcsec),
  columns:
    "r:diaObjectId,r:diaSourceId,r:midpointMjdTai,r:band,r:psfFlux,r:psfFluxErr,r:ra,r:dec",
});
export function readRegion(text: string, region: Region) {
  const { alerts, skipped } = normalizeAlerts(parseRows(text));
  const objects: MapObject[] = alerts.map((latest) => ({
    latest,
    separationArcsec: latest.position
      ? separationArcsec(region, latest.position)
      : null,
  }));
  const distance = (o: MapObject) => o.separationArcsec ?? Infinity;
  objects.sort((a, b) =>
    distance(a) === distance(b) ? 0 : distance(a) - distance(b),
  );
  return { objects, skipped };
}

// The center and width that show every position with some room around it.
export function fitView(
  positions: Position[],
): (Position & { fovDeg: number }) | null {
  if (!positions.length) return null;
  let x = 0,
    y = 0,
    z = 0;
  for (const { raDeg, decDeg } of positions) {
    const flat = Math.cos(decDeg * radians);
    x += flat * Math.cos(raDeg * radians);
    y += flat * Math.sin(raDeg * radians);
    z += Math.sin(decDeg * radians);
  }
  // Points spread evenly around the sky have no middle, so use the first.
  const center =
    Math.hypot(x, y, z) < 1e-6
      ? positions[0]
      : roundPosition({
          raDeg: Math.atan2(y, x) / radians,
          decDeg: Math.atan2(z, Math.hypot(x, y)) / radians,
        });
  const reach =
    Math.max(...positions.map((p) => separationArcsec(center, p))) / 3600;
  return { ...center, fovDeg: Math.min(180, Math.max(0.05, reach * 2.6)) };
}

// Right ascension grows to the left on the sky.
export function panned(
  { raDeg, decDeg }: Position,
  rightDeg: number,
  upDeg: number,
): Position {
  const shrink = Math.max(0.01, Math.cos(decDeg * radians));
  return roundPosition({
    raDeg: raDeg - rightDeg / shrink,
    decDeg: Math.min(90, Math.max(-90, decDeg + upDeg)),
  });
}

export function near<T extends { latest: { position: Position | null } }>(
  items: T[],
  center: Position,
  arcsec: number,
): T[] {
  return items
    .flatMap((item) => {
      const { position } = item.latest;
      const distance = position ? separationArcsec(center, position) : Infinity;
      return distance <= arcsec ? [{ item, distance }] : [];
    })
    .sort((a, b) => a.distance - b.distance)
    .map(({ item }) => item);
}
