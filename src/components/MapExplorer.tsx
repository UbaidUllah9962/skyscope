"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Copy, Telescope } from "lucide-react";
import { flux, time, uncertainty } from "@/lib/compare";
import { placeName, type FeedQuery, type Position } from "@/lib/discovery";
import { objectPath } from "@/lib/object-id";
import { fitView, mapPath, near, type MapObject, type Region } from "@/lib/sky";
import Pager from "./Pager";
import type { Target } from "./SkyMap";

const SkyMap = dynamic(() => import("./SkyMap"), {
  ssr: false,
  loading: () => (
    <p className="sky-failed" role="status">
      Loading the map…
    </p>
  ),
});
const size = 25;
const distance = (arcsec: number | null) =>
  arcsec === null ? "Unknown" : arcsec.toFixed(1) + "″";

function Details({ item }: { item: MapObject }) {
  const [status, setStatus] = useState("");
  const { latest, separationArcsec } = item;
  const { position } = latest;
  async function copy({ raDeg, decDeg }: Position) {
    const text = `${raDeg}, ${decDeg}`;
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Copied!");
    } catch {
      setStatus("Couldn’t copy. The coordinates are " + text);
    }
  }
  return (
    <>
      <h3>{latest.objectId}</h3>
      <dl>
        <dt>Position</dt>
        <dd>{position ? placeName(position) : "Not reported"}</dd>
        {separationArcsec !== null && (
          <>
            <dt>From search center</dt>
            <dd>{distance(separationArcsec)}</dd>
          </>
        )}
        <dt>Latest alert</dt>
        <dd>
          {latest.mjdTai === null
            ? "Not reported"
            : time(latest.mjdTai) + " MJD (TAI)"}
        </dd>
        <dt>Filter</dt>
        <dd>{latest.band ?? "Not reported"}</dd>
        <dt>Difference flux</dt>
        <dd>
          {latest.deltaNjy === null
            ? "Not reported"
            : `${flux(latest.deltaNjy)} nJy`}
        </dd>
        <dt>Uncertainty (nJy)</dt>
        <dd>{uncertainty(latest.errorNjy)}</dd>
      </dl>
      <div className="sky-actions">
        <Link
          href={objectPath(latest.objectId)}
          className="action"
          prefetch={false}
        >
          Open explorer
        </Link>
        {position && (
          <button className="original" onClick={() => copy(position)}>
            <Copy size={16} />
            Copy coordinates
          </button>
        )}
      </div>
      <p role="status">{status}</p>
    </>
  );
}

type Props = {
  objects: MapObject[];
  region?: Region;
  query?: FeedQuery;
  // Where the map starts when there is nothing else to show.
  start?: Target;
  initialId?: string;
  summary?: string;
  children?: React.ReactNode;
};
export default function MapExplorer({
  objects,
  region,
  query,
  start,
  initialId,
  summary,
  children,
}: Props) {
  const router = useRouter();
  const search = useSearchParams();
  const card = useRef<HTMLElement>(null);
  const selectedId = search.get("object") ?? initialId ?? null;
  const index = objects.findIndex((o) => o.latest.objectId === selectedId);
  const selected = objects[index] ?? null;
  const [page, setPage] = useState(index < 0 ? 0 : Math.floor(index / size));
  // Markers too close together to choose between with one click.
  const [choices, setChoices] = useState<MapObject[]>([]);
  const [home] = useState<Target>(() =>
    region
      ? { ...region, fovDeg: (region.radiusArcsec * 2.6) / 3600 }
      : (fitView(
          objects.flatMap(({ latest: { position } }) => position ?? []),
        ) ??
        start ?? { raDeg: 0, decDeg: 0, fovDeg: 60 }),
  );
  const [target, setTarget] = useState<Target>(() =>
    !region && selected?.latest.position
      ? { ...selected.latest.position, fovDeg: 0.2 }
      : home,
  );
  const unplaced = objects.filter((o) => !o.latest.position).length;

  function select({ latest: { objectId } }: MapObject) {
    const at = objects.findIndex((o) => o.latest.objectId === objectId);
    setPage(Math.floor(at / size));
    window.history.replaceState(null, "", mapPath({ region, query, objectId }));
  }
  function pick(position: Position, toleranceArcsec: number) {
    const found = near(objects, position, toleranceArcsec);
    setChoices(found.length > 1 ? found : []);
    if (found[0]) select(found[0]);
  }
  function showOnMap(item: MapObject) {
    setChoices([]);
    select(item);
    if (item.latest.position) setTarget({ ...item.latest.position });
    card.current?.scrollIntoView({ block: "nearest" });
  }

  return (
    <>
      <section className="card sky-card" aria-label="Map" ref={card}>
        <div className="sky-main">
          <SkyMap
            objects={objects}
            region={region ?? null}
            home={home}
            target={target}
            selected={selected}
            onPick={pick}
            onSearch={(region) => router.push(mapPath({ region }))}
          />
        </div>
        <div className="sky-side">
          <h2>Selected object</h2>
          {choices.length > 1 && (
            <div className="sky-choices" role="group" aria-label="Objects here">
              <p>{choices.length} objects overlap here. Choose one:</p>
              <ul>
                {choices.map((o) => (
                  <li key={o.latest.objectId}>
                    <button
                      aria-pressed={o === selected}
                      onClick={() => select(o)}
                    >
                      {o.latest.objectId}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {selected ? (
            <Details key={selected.latest.objectId} item={selected} />
          ) : (
            <p>
              {selectedId && objects.length
                ? `Object ${selectedId} isn’t in these results.`
                : objects.length
                  ? "Choose a marker, or use Show on map in the list."
                  : "Search a region to see objects here."}
            </p>
          )}
        </div>
      </section>
      {children}
      {objects.length > 0 && (
        <section className="card measurements" aria-labelledby="found">
          <div className="table-top">
            <h2 id="found">
              <Telescope />
              {region ? "Objects in this circle" : "Objects from Discover"}
            </h2>
            <Pager
              page={page}
              size={size}
              total={objects.length}
              onPage={setPage}
            />
          </div>
          <div className="scope">
            <p role="status">{summary}</p>
            {unplaced > 0 && (
              <p>
                {unplaced} {unplaced === 1 ? "object has" : "objects have"} no
                reported position, so {unplaced === 1 ? "it is" : "they are"}{" "}
                listed but not on the map.
              </p>
            )}
          </div>
          <div
            className="scroll"
            role="region"
            aria-label="Results table"
            tabIndex={0}
          >
            <table className="found" role="table">
              <caption className="sr">
                Objects on the map. Each row shows the object’s latest alert.
              </caption>
              <thead role="rowgroup">
                <tr role="row">
                  {[
                    "Object",
                    ...(region ? ["Distance"] : []),
                    "Time · MJD (TAI)",
                    "Filter",
                    "Difference flux (nJy)",
                    "Position (degrees)",
                    "Open",
                  ].map((h) => (
                    <th key={h} scope="col" role="columnheader">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody role="rowgroup">
                {objects.slice(page * size, (page + 1) * size).map((item) => {
                  const { latest } = item;
                  const id = latest.objectId;
                  return (
                    <tr
                      key={id}
                      role="row"
                      aria-current={item === selected || undefined}
                    >
                      <th scope="row" role="rowheader">
                        {id}
                      </th>
                      {region && (
                        <td role="cell" data-label="Distance">
                          {distance(item.separationArcsec)}
                        </td>
                      )}
                      <td role="cell" data-label="Time · MJD (TAI)">
                        {latest.mjdTai === null
                          ? "Not reported"
                          : time(latest.mjdTai)}
                      </td>
                      <td role="cell" data-label="Filter">
                        {latest.band ? (
                          <span className="band" data-band={latest.band}>
                            <i />
                            {latest.band}
                          </span>
                        ) : (
                          "Not reported"
                        )}
                      </td>
                      <td role="cell" data-label="Difference flux (nJy)">
                        {latest.deltaNjy === null
                          ? "Not reported"
                          : flux(latest.deltaNjy)}
                      </td>
                      <td role="cell" data-label="Position (degrees)">
                        {latest.position
                          ? placeName(latest.position)
                          : "Not reported"}
                      </td>
                      <td role="cell" data-label="Open">
                        <span className="row-links">
                          {latest.position && (
                            <button
                              onClick={() => showOnMap(item)}
                              aria-label={"Show on map, object " + id}
                            >
                              Show on map
                            </button>
                          )}
                          <Link
                            href={objectPath(id)}
                            prefetch={false}
                            aria-label={"Open explorer for " + id}
                          >
                            Open explorer
                          </Link>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
