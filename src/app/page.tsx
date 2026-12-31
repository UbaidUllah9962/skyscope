import { loadExample, source, exampleId } from "@/lib/fink";
import Explorer from "@/components/Explorer";
import Header from "@/components/Header";
import Notice from "@/components/Notice";
export const dynamic = "force-dynamic";

export default async function Page() {
  const data = await loadExample();
  return (
    <>
      <Header objectId={exampleId} source={source} />
      {"error" in data ? (
        <Notice
          source={source}
          message={
            data.error === "invalid"
              ? "We couldn’t read the measurements."
              : "The archive is unavailable right now."
          }
          retryAt={data.retryAt}
        />
      ) : data.points.length ? (
        <Explorer {...data} source={source} />
      ) : (
        <Notice
          source={source}
          message="No alert measurements returned."
          empty
        />
      )}
    </>
  );
}
