import { loadForced } from "@/lib/feeds";
import { parseObjectId } from "@/lib/object-id";
import { failed, problem } from "@/lib/respond";

// Serves one object's forced readings when a visitor turns them on.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ objectId: string }> },
) {
  const objectId = parseObjectId((await params).objectId);
  if (!objectId) return problem(400, { error: "bad request" });
  const data = await loadForced(objectId);
  if ("error" in data) return failed(data);
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
