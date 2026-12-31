import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import DiscoveryFilters from "@/components/DiscoveryFilters";
import DiscoveryResults, { DiscoveryHead } from "@/components/DiscoveryResults";
import Notice from "@/components/Notice";
import { parseQuery, type FeedQuery } from "@/lib/discovery";
import { loadFeed, loadHistories, loadTags } from "@/lib/feeds";
import { wantsRanking } from "@/lib/ranking";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Discover",
  description: "Browse objects with recent Rubin Observatory alerts from Fink.",
};

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function Filters({ query }: { query: FeedQuery }) {
  const data = await loadTags();
  return (
    <>
      <DiscoveryFilters
        query={query}
        tags={"error" in data ? null : data.tags}
      />
      {"error" in data && (
        <p role="status" className="feed-note">
          We couldn’t load the list of feeds, so only the current one is shown.
        </p>
      )}
    </>
  );
}

async function Feed({ query, rank }: { query: FeedQuery; rank: boolean }) {
  const feeds = await loadTags();
  if (!("error" in feeds) && !feeds.tags.some((t) => t.name === query.tag))
    return (
      <Notice
        section
        empty
        message={`Fink doesn’t offer a feed called ${query.tag}.`}
        hint="Choose a feed from the list above."
        clearHref="/discover"
      />
    );
  const data = await loadFeed(query);
  if ("error" in data)
    return (
      <Notice
        section
        source={`https://lsst.fink-portal.org/?action=tag&tag=${query.tag}&last=${query.n}`}
        message={
          data.error === "invalid"
            ? "We couldn’t read the alerts Fink returned."
            : "Fink is unavailable right now."
        }
        hint="This doesn’t mean there are no alerts."
        retryAt={data.retryAt}
      />
    );
  if (!data.objects.length)
    return (
      <Notice
        section
        empty
        message="No matching alerts were returned."
        hint="Try other dates or another feed."
        clearHref="/discover"
        showExample
      />
    );
  const ranking = rank
    ? await loadHistories(data.objects.map((o) => o.objectId))
    : undefined;
  return <DiscoveryResults query={query} {...data} ranking={ranking} />;
}

function Loading() {
  return (
    <section className="card measurements">
      <p role="status" className="scope">
        Loading alerts…
      </p>
      <div className="scroll">
        <table className="found">
          <DiscoveryHead />
        </table>
      </div>
    </section>
  );
}

export default async function Page({ searchParams }: Props) {
  const params = await searchParams;
  const { query, problem } = parseQuery(params);
  const key = JSON.stringify(query);
  return (
    <main id="main" className="wrap discover">
      <h1>Discover</h1>
      <p className="intro">
        Browse objects with recent alerts from the Rubin Observatory. If you
        know an object’s ID, search for it above, or{" "}
        <Link href="/" prefetch={false}>
          try the example
        </Link>
        . You can also{" "}
        <Link href="/map" prefetch={false}>
          search by coordinates
        </Link>
        .
      </p>
      <Suspense
        key={"filters" + key}
        fallback={<DiscoveryFilters query={query} tags={null} />}
      >
        <Filters query={query} />
      </Suspense>
      {problem ? (
        <Notice section empty message={problem} clearHref="/discover" />
      ) : (
        <Suspense key={key} fallback={<Loading />}>
          <Feed query={query} rank={wantsRanking(params)} />
        </Suspense>
      )}
    </main>
  );
}
