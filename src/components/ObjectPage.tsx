import { Suspense } from "react";
import { loadObject } from "@/lib/fink";
import { exampleId, sourceUrl } from "@/lib/object-id";
import Explorer from "./Explorer";
import Header from "./Header";
import Notice from "./Notice";

function Loading() {
  return (
    <main id="main" className="wrap dashboard">
      <section className="card loading" role="status">
        <span />
        Loading measurements…
      </section>
      <div className="card" aria-hidden />
    </main>
  );
}

async function Observations({ objectId }: { objectId: string }) {
  const data = await loadObject(objectId);
  const source = sourceUrl(objectId);
  if ("error" in data)
    return (
      <Notice
        source={source}
        message={
          data.error === "invalid"
            ? "We couldn’t read the measurements."
            : "The archive is unavailable right now."
        }
        retryAt={data.retryAt}
      />
    );
  if (!data.points.length)
    return (
      <Notice
        source={source}
        message="Fink returned no measurements for this object."
        hint="Check the ID and search again, or open the example."
        showExample={objectId !== exampleId}
        empty
      />
    );
  return <Explorer key={objectId} {...data} source={source} />;
}

// The caller validates objectId, so the header is right before any data loads.
export default function ObjectPage({
  objectId,
  hero = false,
}: {
  objectId: string;
  hero?: boolean;
}) {
  return (
    <>
      <Header objectId={objectId} source={sourceUrl(objectId)} hero={hero} />
      <Suspense key={objectId} fallback={<Loading />}>
        <Observations objectId={objectId} />
      </Suspense>
    </>
  );
}
