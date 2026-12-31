import Header from "@/components/Header";
import { source, exampleId } from "@/lib/fink";
export default function Loading() {
  return (
    <>
      <Header objectId={exampleId} source={source} />
      <main className="wrap dashboard">
        <section className="card loading" role="status">
          <span />
          Loading measurements…
        </section>
        <div className="card" aria-hidden />
      </main>
    </>
  );
}
