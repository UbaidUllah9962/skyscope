import { parseCutout } from "@/lib/cutouts";
import { loadCutout } from "@/lib/feeds";

const problem = (status: number, body: object, headers?: HeadersInit) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });

// Serves one Fink image. Only known image options reach Fink.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ sourceId: string }> },
) {
  const { sourceId } = await params;
  const cutout = parseCutout(sourceId, new URL(request.url).searchParams);
  if (!cutout) return problem(400, { error: "bad request" });
  const data = await loadCutout(cutout);
  if ("error" in data) {
    const { error, retryAt } = data;
    const wait = Math.max(1, Math.ceil((retryAt - Date.now()) / 1000));
    return problem(
      error === "invalid" ? 502 : 503,
      { error, retryAt },
      { "Retry-After": String(wait) },
    );
  }
  if (!data.bytes) return problem(404, { error: "missing" });
  const fits = cutout.format === "fits";
  return new Response(data.bytes, {
    headers: {
      "Content-Type": fits ? "application/fits" : "image/png",
      // The images of an alert don't change once it has been sent out.
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      ...(fits && {
        "Content-Disposition": `attachment; filename="${cutout.sourceId}_${cutout.kind}.fits"`,
      }),
    },
  });
}
