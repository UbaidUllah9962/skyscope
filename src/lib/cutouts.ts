import { parseObjectId } from "./object-id";

export const kinds = ["Science", "Template", "Difference"] as const;
export type Kind = (typeof kinds)[number];
export const stretches = ["sigmoid", "linear", "log"] as const;
export type Stretch = (typeof stretches)[number];
// One small image around one alert. PNG is a preview with adjusted contrast.
// FITS is the original file with measured values, uncertainty and mask.
export type Cutout = {
  sourceId: string;
  kind: Kind;
  stretch: Stretch;
  format: "png" | "fits";
};

export function parseCutout(
  id: string,
  params: { get(name: string): string | null },
): Cutout | null {
  const read = <T extends string>(name: string, allowed: readonly T[]) => {
    const value = params.get(name);
    return value === null ? allowed[0] : allowed.find((v) => v === value);
  };
  const sourceId = parseObjectId(id),
    kind = read("kind", kinds),
    stretch = read("stretch", stretches),
    format = read("format", ["png", "fits"]);
  if (!sourceId || !kind || !stretch || !format) return null;
  return {
    sourceId,
    kind,
    stretch: format === "fits" ? stretches[0] : stretch,
    format,
  };
}

export function cutoutPath({ sourceId, kind, stretch, format }: Cutout) {
  const params = new URLSearchParams({ kind });
  if (format === "fits") params.set("format", format);
  else params.set("stretch", stretch);
  return `/api/cutouts/${sourceId}?${params}`;
}

export const cutoutBody = ({
  sourceId,
  kind,
  stretch,
  format,
}: Cutout): Record<string, string> => ({
  diaSourceId: sourceId,
  kind,
  "output-format": format.toUpperCase(),
  ...(format === "png" && { stretch }),
});

const signatures = {
  png: [0x89, 0x50, 0x4e, 0x47],
  fits: [...new TextEncoder().encode("SIMPLE  =")],
};
// Fink answers 200 with an empty file when it has no image for an alert.
export function readCutout(
  bytes: Uint8Array<ArrayBuffer>,
  { format }: Pick<Cutout, "format">,
) {
  if (!bytes.length) return { bytes: null };
  if (signatures[format].some((byte, i) => bytes[i] !== byte))
    throw new Error("Unexpected Fink image");
  return { bytes };
}
