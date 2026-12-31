import type { Position } from "./discovery";
import type { Region } from "./sky";

// Everything specific to Aladin Lite lives here. Check this file when changing
// the pinned version.
export const surveys = [
  {
    id: "red",
    name: "DSS2 Red",
    url: "https://alasky.cds.unistra.fr/DSS/DSS2Merged",
    credit: "Digitized Sky Survey, STScI/NASA. Healpixed by CDS.",
    taken: "1984 to 1998",
  },
  {
    id: "color",
    name: "DSS2 Color",
    url: "https://alasky.cds.unistra.fr/DSS/DSSColor",
    credit: "Digitized Sky Survey, STScI/NASA. Colored and Healpixed by CDS.",
    taken: "1975 to 1998",
  },
] as const;
export type Survey = (typeof surveys)[number];
export type Marker = { id: string; position: Position };
type Handlers = { onPick(position: Position): void; onMove(): void };

async function create(host: HTMLElement) {
  const { default: A } = await import("aladin-lite");
  await A.init;
  const element = document.createElement("div");
  element.className = "sky-canvas";
  host.append(element);
  const aladin = A.aladin(element, {
    survey: surveys[0].url,
    hipsList: [],
    cooFrame: "ICRSd",
    projection: "SIN",
    target: "0 +0",
    fov: 1,
    mode: "dark",
    // Aladin reports the page address and referrer to its makers by default.
    log: false,
    reticleColor: "#b89aff",
    showContextMenu: false,
    showCooLocation: false,
    showFov: false,
    showFrame: false,
    showFullscreenControl: false,
    showLayersControl: false,
    showProjectionControl: false,
    showStatusBar: false,
    showZoomControl: false,
  });
  const area = A.graphicOverlay({ color: "#b89aff", lineWidth: 2 }),
    markers = A.catalog({
      name: "alerts",
      shape: "circle",
      color: "#57dfd0",
      sourceSize: 12,
    }),
    selection = A.catalog({
      name: "selected",
      shape: "square",
      color: "#ffc479",
      sourceSize: 26,
    });
  aladin.addOverlay(area);
  aladin.addCatalog(markers);
  aladin.addCatalog(selection);

  let handlers: Handlers | null = null;
  let background: string = surveys[0].url;
  // One click can report several markers, so only pass on the first.
  let picked = false;
  aladin.on("objectClicked", (source) => {
    if (!source?.data?.id || picked) return;
    picked = true;
    setTimeout(() => (picked = false));
    handlers?.onPick({ raDeg: source.ra, decDeg: source.dec });
  });
  aladin.on("positionChanged", () => handlers?.onMove());
  aladin.on("zoomChanged", () => handlers?.onMove());

  // Aladin redraws forever and cannot be destroyed. Pause it while no page
  // shows it by swapping out the callback it schedules for every frame.
  const { redrawClbk } = aladin.view;
  function pause() {
    if (redrawClbk) aladin.view.redrawClbk = () => {};
  }
  function resume() {
    if (!redrawClbk || aladin.view.redrawClbk === redrawClbk) return;
    aladin.view.redrawClbk = redrawClbk;
    requestAnimationFrame(redrawClbk);
  }

  return {
    attach(next: HTMLElement, callbacks: Handlers) {
      handlers = callbacks;
      next.append(element);
      resume();
      // Aladin tells its engine about a new size slightly later, which would
      // rescale a zoom set in the meantime. Do it now instead.
      aladin.view.fixLayoutDimensions?.();
      aladin.view.wasm?.resize(element.clientWidth, element.clientHeight);
    },
    // A newer page may already have taken the viewer over.
    detach(from: HTMLElement) {
      if (element.parentNode !== from) return;
      handlers = null;
      element.remove();
      pause();
    },
    show(items: Marker[], region: Region | null) {
      area.removeAll();
      if (region)
        area.add(
          A.circle(region.raDeg, region.decDeg, region.radiusArcsec / 3600),
        );
      markers.clear();
      // Keep the sky visible behind a crowded field.
      markers.setSourceSize(items.length > 200 ? 6 : 12);
      markers.addSources(
        items.map(({ id, position }) =>
          A.source(position.raDeg, position.decDeg, { id }),
        ),
      );
    },
    select(item: Marker | null) {
      selection.clear();
      if (item)
        selection.addSources([
          A.source(item.position.raDeg, item.position.decDeg, { id: item.id }),
        ]);
    },
    setMarkers(visible: boolean) {
      for (const layer of [area, markers, selection])
        if (visible) layer.show();
        else layer.hide();
    },
    // Setting the same survey again would download its tiles again.
    setSurvey({ url }: Survey) {
      if (url === background) return;
      background = url;
      aladin.setImageSurvey(url);
    },
    // The angle is for the shorter side, so a circle that wide always fits.
    look({ raDeg, decDeg }: Position, fovDeg?: number) {
      if (fovDeg) {
        const { clientWidth: w, clientHeight: h } = element;
        aladin.setFoV(Math.min(180, (fovDeg * w) / Math.min(w, h || w)));
      }
      aladin.gotoRaDec(raDeg, decDeg);
      handlers?.onMove();
    },
    center(): Position {
      const [raDeg, decDeg] = aladin.getRaDec();
      return { raDeg, decDeg };
    },
    // Width and height of the visible sky, in degrees.
    field: () => aladin.getFov(),
    width: () => element.clientWidth,
  };
}
export type SkyViewer = Awaited<ReturnType<typeof create>>;

// Each viewer holds on to graphics memory, so every map page shares one.
let shared: Promise<SkyViewer> | undefined;
export function openSkyViewer(host: HTMLElement) {
  shared ??= create(host).catch((error) => {
    shared = undefined;
    host.replaceChildren();
    throw error;
  });
  return shared;
}
