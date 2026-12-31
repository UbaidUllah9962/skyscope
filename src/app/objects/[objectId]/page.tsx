import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ObjectPage from "@/components/ObjectPage";
import { parseObjectId } from "@/lib/object-id";
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ objectId: string }> };
async function readId({ params }: Props) {
  const { objectId } = await params;
  try {
    return parseObjectId(decodeURIComponent(objectId));
  } catch {
    return null;
  }
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const id = await readId(props);
  return { title: id ? "Rubin object " + id : "Invalid object ID" };
}

export default async function Page(props: Props) {
  const id = await readId(props);
  if (!id) notFound();
  return <ObjectPage objectId={id} />;
}
