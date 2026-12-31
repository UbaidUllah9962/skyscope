import ObjectPage from "@/components/ObjectPage";
import { exampleId } from "@/lib/object-id";
export const dynamic = "force-dynamic";

export default function Page() {
  return <ObjectPage objectId={exampleId} hero />;
}
