// The parts of Aladin Lite 3.9.5 used in src/lib/sky-viewer.ts. The package
// ships without types.
declare module "aladin-lite" {
  export type Source = { ra: number; dec: number; data?: { id?: string } };
  export type Catalog = {
    addSources(sources: Source[]): void;
    clear(): void;
    setSourceSize(pixels: number): void;
    show(): void;
    hide(): void;
  };
  export type Overlay = {
    add(shape: unknown): void;
    removeAll(): void;
    show(): void;
    hide(): void;
  };
  export type Aladin = {
    view: {
      redrawClbk?: () => void;
      fixLayoutDimensions?: () => void;
      wasm?: { resize(width: number, height: number): void };
    };
    addCatalog(catalog: Catalog): void;
    addOverlay(overlay: Overlay): void;
    gotoRaDec(ra: number, dec: number): void;
    getRaDec(): [number, number];
    setFoV(degrees: number): void;
    getFov(): [number, number];
    setImageSurvey(url: string): void;
    on(event: "objectClicked", handler: (source: Source | null) => void): void;
    on(event: "positionChanged" | "zoomChanged", handler: () => void): void;
  };
  const A: {
    init: Promise<void>;
    aladin(element: HTMLElement, options: Record<string, unknown>): Aladin;
    catalog(options: Record<string, unknown>): Catalog;
    source(ra: number, dec: number, data?: { id: string }): Source;
    graphicOverlay(options: Record<string, unknown>): Overlay;
    circle(ra: number, dec: number, radiusDeg: number): unknown;
  };
  export default A;
}
