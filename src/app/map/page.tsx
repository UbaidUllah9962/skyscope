import type { Metadata } from "next";
import { Suspense } from "react";
import MapExplorer from "@/components/MapExplorer";
import Notice from "@/components/Notice";
import RegionForm, { type RegionText } from "@/components/RegionForm";
import StaleNotice, { utc } from "@/components/StaleNotice";
import type { Failure } from "@/lib/archive";
import { feedLabel, type FeedQuery } from "@/lib/discovery";
import { loadFeed, loadRegion } from "@/lib/feeds";
import { loadObject } from "@/lib/fink";
import { sourceUrl } from "@/lib/object-id";
import {
  defaultRadius,
  exampleRegion,
  mapPath,
  parseMap,
  type MapRequest,
  type Region,
} from "@/lib/sky";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Sky map",
  description: "Find objects with Rubin Observatory alerts by sky position.",
};

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
const formText = ({ raDeg, decDeg, radiusArcsec }: Region): RegionText => {
  const params = new URL(
    "http://x" + mapPath({ region: { raDeg, decDeg, radiusArcsec } }),
  ).searchParams;
  return {
    ra: params.get("ra")!,
    dec: params.get("dec")!,
    radius: params.get("radiusArcsec")!,
  };
};
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function Failed({ failure, what }: { failure: Failure; what: string }) {
  return (
    <Notice
      section
      message={
        failure.error === "invalid"
          ? `We couldn’t read the ${what} Fink returned.`
          : "Fink is unavailable right now."
      }
      hint="This doesn’t mean there is nothing here."
      retryAt={failure.retryAt}
    />
  );
}

async function RegionResults({
  region,
  objectId,
}: {
  region: Region;
  objectId?: string;
}) {
  const data = await loadRegion(region);
  if ("error" in data)
    return (
      <MapExplorer objects={[]} region={region}>
        <Failed failure={data} what="objects" />
      </MapExplorer>
    );
  const { objects, skipped, fetchedAt, stale } = data;
  return (
    <>
      {stale && <StaleNotice subject="objects" fetchedAt={fetchedAt} />}
      <MapExplorer
        objects={objects}
        region={region}
        initialId={objectId}
        summary={
          `${count(objects.length, "object")} with alerts within ${region.radiusArcsec}″, nearest first. ` +
          (skipped ? `${count(skipped, "unusable row")} skipped. ` : "") +
          `Retrieved ${utc(fetchedAt)}.`
        }
      >
        {!objects.length && (
          <Notice
            section
            empty
            message="No objects with alerts were returned for this circle."
            hint="Try a larger radius or another position. Rubin hasn’t covered the whole sky."
          />
        )}
      </MapExplorer>
    </>
  );
}

async function FeedResults({ query }: { query: FeedQuery }) {
  const data = await loadFeed(query);
  if ("error" in data) return <Failed failure={data} what="alerts" />;
  if (!data.objects.length)
    return (
      <Notice
        section
        empty
        message="No matching alerts were returned."
        hint="Change the dates or the feed in Discover, or search by coordinates."
      />
    );
  return (
    <>
      {data.stale && (
        <StaleNotice subject="alerts" fetchedAt={data.fetchedAt} />
      )}
      <MapExplorer
        query={query}
        objects={data.objects.map(({ latest }) => ({
          latest,
          separationArcsec: null,
        }))}
        summary={`${count(data.objects.length, "object")} from ${count(data.alerts, "alert")} in ${feedLabel(query.tag)}, a sample of up to ${query.n}. Retrieved ${utc(data.fetchedAt)}.`}
      />
    </>
  );
}

async function ObjectRegion({ objectId }: { objectId: string }) {
  const data = await loadObject(objectId);
  if ("error" in data || !data.position)
    return (
      <>
        <RegionForm />
        {"error" in data ? (
          <Failed failure={data} what="position" />
        ) : (
          <Notice
            section
            empty
            source={sourceUrl(objectId)}
            message={
              data.points.length
                ? "Fink didn’t report a position for this object."
                : "Fink returned no measurements for this object."
            }
            hint="You can still search by coordinates."
          />
        )}
      </>
    );
  const region = { ...data.position, radiusArcsec: defaultRadius };
  return (
    <>
      <RegionForm {...formText(region)} />
      <p className="feed-note">
        Centered on object {objectId}, at the position in its latest Fink alert.
      </p>
      <RegionResults region={region} objectId={objectId} />
    </>
  );
}

const Loading = () => (
  <section className="card sky-loading" role="status">
    Loading objects…
  </section>
);

function Content({ request, raw }: { request: MapRequest; raw: RegionText }) {
  switch (request.kind) {
    case "start":
      return (
        <>
          <RegionForm />
          <MapExplorer objects={[]} start={{ ...exampleRegion, fovDeg: 1 }} />
        </>
      );
    case "problem":
      return (
        <>
          <RegionForm {...raw} />
          <Notice section empty message={request.problem} />
        </>
      );
    case "object":
      return (
        <Suspense
          key={request.objectId}
          fallback={
            <>
              <RegionForm />
              <Loading />
            </>
          }
        >
          <ObjectRegion objectId={request.objectId} />
        </Suspense>
      );
    case "feed":
      return (
        <>
          <RegionForm />
          <Suspense key={JSON.stringify(request)} fallback={<Loading />}>
            <FeedResults query={request.query} />
          </Suspense>
        </>
      );
    case "region":
      return (
        <>
          <RegionForm {...formText(request.region)} />
          <Suspense key={JSON.stringify(request)} fallback={<Loading />}>
            <RegionResults region={request.region} />
          </Suspense>
        </>
      );
  }
}

export default async function Page({ searchParams }: Props) {
  const params = await searchParams;
  const text = (name: string) => [params[name]].flat()[0];
  return (
    <main id="main" className="wrap discover">
      <h1>Sky map</h1>
      <p className="intro">
        Find objects with Rubin Observatory alerts by where they are in the sky.
      </p>
      <Content
        request={parseMap(params)}
        raw={{
          ra: text("ra"),
          dec: text("dec"),
          radius: text("radiusArcsec"),
        }}
      />
    </main>
  );
}
