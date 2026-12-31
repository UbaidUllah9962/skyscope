"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { LocateFixed, Minus, Plus, Search } from "lucide-react";
import { placeName, type Position } from "@/lib/discovery";
import {
  maxRadius,
  panned,
  roundPosition,
  type MapObject,
  type Region,
} from "@/lib/sky";
import { openSkyViewer, surveys, type SkyViewer } from "@/lib/sky-viewer";

export type Target = Position & { fovDeg?: number };
type Props = {
  objects: MapObject[];
  region: Region | null;
  home: Target;
  // Where to look now. A new object moves the map, even to the same place.
  target: Target;
  selected: MapObject | null;
  onPick(position: Position, toleranceArcsec: number): void;
  onSearch(region: Region): void;
};
const width = (deg: number) =>
  deg >= 1
    ? `${deg.toFixed(1)}°`
    : deg * 60 >= 1
      ? `${(deg * 60).toFixed(1)}′`
      : `${(deg * 3600).toFixed(0)}″`;

export default function SkyMap({
  objects,
  region,
  home,
  target,
  selected,
  onPick,
  onSearch,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [viewer, setViewer] = useState<SkyViewer | null>(null);
  const [failed, setFailed] = useState(false);
  const [survey, setSurvey] = useState<(typeof surveys)[number]>(surveys[0]);
  const [noBackground, setNoBackground] = useState(false);
  const [markers, setMarkers] = useState(true);
  const [view, setView] = useState<(Position & { fovDeg: number }) | null>(
    null,
  );

  const pick = useEffectEvent((position: Position) => {
    if (!viewer) return;
    const arcsecPerPixel = (viewer.field()[0] * 3600) / viewer.width();
    onPick(position, arcsecPerPixel * 10);
  });
  useEffect(() => {
    const element = host.current!;
    let opened: SkyViewer | undefined,
      closed = false;
    openSkyViewer(element).then(
      (next) => {
        if (closed) return;
        opened = next;
        next.attach(element, {
          onPick: (position) => pick(position),
          onMove: () => setView({ ...next.center(), fovDeg: next.field()[0] }),
        });
        setViewer(next);
      },
      (error) => {
        console.error("The sky map could not start", error);
        if (!closed) setFailed(true);
      },
    );
    return () => {
      closed = true;
      opened?.detach(element);
    };
  }, []);

  useEffect(() => {
    viewer?.show(
      objects.flatMap(({ latest: { objectId, position } }) =>
        position ? [{ id: objectId, position }] : [],
      ),
      region,
    );
  }, [viewer, objects, region]);
  useEffect(() => {
    const position = selected?.latest.position;
    viewer?.select(
      position ? { id: selected.latest.objectId, position } : null,
    );
  }, [viewer, selected]);
  useEffect(() => viewer?.look(target, target.fovDeg), [viewer, target]);
  useEffect(() => viewer?.setMarkers(markers), [viewer, markers]);
  useEffect(() => {
    if (!viewer) return;
    viewer.setSurvey(survey);
    // Aladin does not report a survey it cannot reach, so check separately.
    const check = new AbortController();
    fetch(survey.url + "/properties", { signal: check.signal }).then(
      (response) => setNoBackground(!response.ok),
      () => !check.signal.aborted && setNoBackground(true),
    );
    return () => check.abort();
  }, [viewer, survey]);

  if (failed)
    return (
      <div className="sky-failed" role="status">
        <p>
          <strong>The map can’t be shown in this browser.</strong> It needs
          WebGL 2. The coordinate search and results still work.
        </p>
      </div>
    );

  function zoom(factor: number) {
    if (!viewer) return;
    const fov = Math.min(...viewer.field()) * factor;
    viewer.look(viewer.center(), Math.min(180, Math.max(0.002, fov)));
  }
  function searchHere() {
    if (!viewer) return;
    const half = (Math.min(...viewer.field()) / 2) * 3600;
    onSearch({
      ...roundPosition(viewer.center()),
      radiusArcsec: Math.max(1, Math.floor(Math.min(maxRadius, half))),
    });
  }
  function onKeyDown(event: React.KeyboardEvent) {
    if (!viewer || event.ctrlKey || event.metaKey || event.altKey) return;
    const step = viewer.field()[0] / 8;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    if (moves[event.key])
      viewer.look(panned(viewer.center(), ...moves[event.key]));
    else if (event.key === "+" || event.key === "=") zoom(0.5);
    else if (event.key === "-") zoom(2);
    else return;
    event.preventDefault();
  }

  return (
    <>
      <div className="sky-tools">
        <button className="action" onClick={searchHere} disabled={!viewer}>
          <Search size={16} />
          Search this area
        </button>
        <div className="sky-zoom">
          <button
            className="icon"
            aria-label="Zoom in"
            onClick={() => zoom(0.5)}
            disabled={!viewer}
          >
            <Plus size={18} />
          </button>
          <button
            className="icon"
            aria-label="Zoom out"
            onClick={() => zoom(2)}
            disabled={!viewer}
          >
            <Minus size={18} />
          </button>
          <button
            className="icon"
            aria-label="Recenter"
            title="Recenter"
            onClick={() => viewer?.look(home, home.fovDeg)}
            disabled={!viewer}
          >
            <LocateFixed size={18} />
          </button>
        </div>
        <label>
          Background
          <select
            value={survey.id}
            onChange={(e) =>
              setSurvey(surveys.find((s) => s.id === e.target.value)!)
            }
          >
            {surveys.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="sky-check">
          <input
            type="checkbox"
            checked={markers}
            onChange={(e) => setMarkers(e.target.checked)}
          />
          Show markers
        </label>
      </div>
      <div
        ref={host}
        className="sky-host"
        role="group"
        tabIndex={0}
        aria-label="Sky map. Arrow keys move it, plus and minus zoom. Every marker is also in the list below."
        onKeyDown={onKeyDown}
      />
      <div className="sky-caption">
        <p>
          {view
            ? `Center ${placeName(view)}. View ${width(view.fovDeg)} wide.`
            : "Loading the map…"}{" "}
          Search this area covers up to {maxRadius}″ around the center.
        </p>
        {noBackground && (
          <p role="status" className="sky-warning">
            The background image couldn’t be loaded. The markers are still in
            the right place.
          </p>
        )}
        <p>
          Background: {survey.name}, {survey.credit} It was photographed from{" "}
          {survey.taken}, not by Rubin, so it doesn’t show the changes measured
          here. Map by{" "}
          <a
            href="https://aladin.cds.unistra.fr/"
            target="_blank"
            rel="noreferrer"
          >
            Aladin Lite
          </a>
          , CDS.
        </p>
      </div>
    </>
  );
}
