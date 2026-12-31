# SkyScope | From one light curve to a sky explorer

Implementation plan for the supplied Next.js project, version 1.0.0  
31 December 2026 · Proposed work · Repository location `docs/SKYSCOPE_ROADMAP.md`

**First milestone** — Make the existing explorer work for any supported Rubin object ID. Then build Discover, Map, Images and Analysis around the same object and observations. Start without a database or a bulk archive download.

**End-to-end experience** — A visitor finds a recent alert, locates the object on the sky, selects two measurements in one filter, inspects the corresponding telescope cutouts and shares a link that restores the selection. A researcher can check the original data and export the rows used in the calculation.

| Build order | Visitor's question | Deliverable | Depends on |
| --- | --- | --- | --- |
| 1. Layout and navigation | How do I open a particular object? | Responsive shell, ID search and reusable explorer | Parameterized data loader |
| 2. Discovery dashboard | Which objects have recent alerts? | Filtered results with clear coverage and source links | String IDs and bounded queries |
| 3. Interactive sky map | Where is this object and what is nearby? | Survey background, alert overlay and synchronized list | Verified coordinates and region search |
| 4. Telescope image comparison | What did the telescope record at A and B? | Alert cutouts, two-epoch view and alignment checks | Stable observation IDs |
| 5. Advanced scientific analysis | How large is the change and what are the limits? | Per-filter summaries, diagnostics, exports and optional period search | Validated measurements and selection |

## What the project already does

The root page loads Rubin object `313761043604045880` through Fink. It groups observations by filter, defaults to the most observed band, selects the latest pair and lets visitors change A or B through a keyboard-accessible chart or paginated table. The current four source fields give time, band, difference flux and uncertainty. They do not provide coordinates or image identifiers.

| Existing file | Keep | Change |
| --- | --- | --- |
| `src/app/page.tsx` | Working example at `/`, including error and empty states | Extract a shared server component for the example and dynamic route |
| `src/app/layout.tsx`, `src/app/globals.css` | Local fonts, dark palette, focus styles, responsive spacing | Add navigation, per-page titles, skip link and consistent form controls |
| `src/components/Header.tsx` | Summit illustration, copy ID and original-observations link | Separate global navigation from the object-specific header |
| `src/components/Explorer.tsx` | Shared state for chart, comparison and table | Extract selection logic and share it with Images and Analysis |
| `src/components/LightCurve.tsx`, `Measurements.tsx` | Keyboard controls, error bars and 25-row pages | Add an action to inspect the selected alert images |
| `src/lib/compare.ts`, `axes.ts` | Chronological selection, band restrictions and chart bounds | Preserve provider IDs through grouping, add pure analysis helpers separately |
| `src/lib/fink.ts`, `src/components/Notice.tsx` | Validation, timeout, request sharing, retry time and source link | Key requests by query and distinguish unsupported data from an outage |
| `src/lib/fink.test.ts`, `scripts/smoke.mjs` | Offline tests and optional browser checks | Extend coverage without putting live queries into continuous integration |

Paths in this guide are relative to the repository root. New paths, route names, limits and defaults are design proposals. The API examples follow the linked documentation. Validate actual payloads during integration before enabling features publicly.

## 1. Layout and navigation

### Routes and screen structure

| URL | Content and primary action |
| --- | --- |
| `/` | Keep the current example and add **Discover more objects**. Preserve existing bookmarks and smoke checks. |
| `/discover` | Search by Rubin object ID or browse a selection of recent alerts. |
| `/map` | Search a sky region or display the current discovery results. |
| `/objects/[objectId]` | Light curve, A/B comparison, measurements and attribution. |
| `/objects/[objectId]?view=images` | Inspect the selected observation or compare two epochs. |
| `/objects/[objectId]?view=analysis` | Analyze the current filter and export results. |
| `/about` | Explain the data, terminology, coverage, methods and attribution. *Built.* |

**Desktop.** Put the wordmark, Discover, Sky map, About and a compact object search in one row. Use the existing 1220 px maximum width. On object pages show the ID, copy button, source link and optional map action above the tabs. Keep the chart at roughly two thirds width, comparison beside it and the table across the full row. Retain the illustrated header on the example. Give data pages a compact heading.

**Phone.** Stack the search, object identity, tabs, filter chips, chart, comparison and table in reading order. Wrap long IDs without truncating the copied value. Collapse secondary controls into a labeled menu. Keep horizontal scrolling inside a labeled table container if needed. Use at least 44 px touch targets for the main controls. Test at 320, 360, 390, 768, 1024 and 1440 px and at 200% zoom.

**Accessibility.** Use real links for navigation, visible focus, one main landmark and one page heading. Keep the current chart keyboard controls and table alternative. Label bands and A/B with text as well as color. Announce completed searches and errors once. Restore focus after closing a drawer. Respect reduced motion.

### First implementation tasks

- [x] Add `src/components/SiteNav.tsx`, `ObjectSearch.tsx` and `ObjectPage.tsx`. Reuse the server component from both page routes. Only expose destinations when they work.
- [x] Create `src/app/objects/[objectId]/page.tsx`. Await the route parameters, validate the entire trimmed ID as decimal digits within the supported provider range and keep it as a string. Reject malformed input before any request.
- [x] Replace the fixed source URL with a function of the validated ID. Keep `loadExample()` as a small wrapper around `loadObject(exampleId)`. Reset client state on object changes using the object ID as the React key.
- [x] Add `src/lib/explorer-state.ts` to parse and serialize `view`, `band`, `a` and `b`. Use source IDs for A and B. Resolve selections against the returned rows for the same object and band. Keep tab switches local to the loaded dataset. *`view=images` arrived with PR 4 and `view=analysis` with PR 5.*
- [x] If a shared selection has expired, explain which observation is unavailable and offer **Use latest pair**. Never silently show another pair as the requested one. Before stable IDs are available, share only the object and filter.
- [x] On filter change, reset to the latest pair for that band, clear the old selection parameters and return to page one. Preserve the global day-zero origin. Avoid server requests for chart clicks, error bars and pagination.

**Acceptance check.** Paste the example ID into search and compare the dynamic page with the original. Open a second supported ID and go back. Confirm the title, source link, table, selection and cached data all belong to the current object. Invalid input must leave a clear way to correct it.

## 2. Discovery dashboard

Build `src/app/discover/page.tsx`, `DiscoveryFilters.tsx`, `DiscoveryResults.tsx` and `src/lib/discovery.ts`. Use one list of normalized results for both table and card layouts.

1. **Search first.** A labeled **Rubin object ID** field opens the exact object. Include **Try the example**. Provide a separate **Search by coordinates** action to open the map.
2. **Choose a feed.** Start with the documented Fink tag `in_tns`. Explain that this selects alerts associated with reports to the Transient Name Server. Read the available tag dictionary before adding options. Keep provider labels and descriptions available.
3. **Set the sample.** Request up to 50 matching alerts by default. Offer 10, 25 or 50. Add optional date bounds with an explicit time convention after checking provider semantics. Without dates, label the feed “Latest matching alerts”. Show the retrieval time in UTC.
4. **Summarize scope.** Show returned alerts, unique objects and the latest observed time in the returned sample. Display the selected tag, query bounds and any truncation. Never label a limited query as the total number of discoveries across the sky.
5. **Group and sort.** Deduplicate repeated alert IDs, group by object ID and sort by latest matching MJD descending, breaking ties by string ID. Show the latest matching filter, signed difference flux in nJy, uncertainty, matching alert count and coordinates when present. Sort and paginate locally. Label local filters “Within these results”.
6. **Open a result.** Provide **View light curve**, **Locate on map** and **View on Fink**. Fetch the object's available history through the sources endpoint when opened. Tag matches alone may omit most of its history. Keep the query and page in the URL so Back restores the list.

**Optional ranking.** On explicit request, load a small bounded set of full histories in one batch. Group by object and filter. For the selected filter, rank by the absolute difference of its latest two distinct-time readings. Show the signed change, elapsed days and error values. Exclude insufficient pairs and show the number excluded. Never rank mixed filters together or describe this as a discovery probability. *Built. In a live sample 143 of 172 latest pairs were less than an hour apart, so the default compares with an earlier night and the latest two readings are a choice.*

| Condition | What the visitor sees |
| --- | --- |
| Initial load | Stable column headings and a loading message. No invented counts. |
| Valid empty sample | “No matching alerts were returned.” Offer clear filters and the example. |
| Missing position | Keep the result. Explain why the map action is unavailable. |
| Provider throttling | Show the retry time. Keep any previous result visibly dated and tied to its original query. |
| Unreadable response | Show a data error with a source link. Do not report zero alerts. |

**Acceptance check.** With five distinct test alerts referencing three objects, render five alerts and three object rows. Opening one object must show its available history, including rows outside the tag. Clicking Back restores the same filters without fetching one history per card.

## 3. Interactive sky map

Use a client-only `SkyMap.tsx` on `src/app/map/page.tsx`. Load [Aladin Lite](https://aladin.cds.unistra.fr/AladinLite/doc/API/examples/cat-custom-shape/) only when this route is opened. Pin a reviewed version and isolate viewer-specific calls in `src/lib/sky-viewer.ts`.

- **Start position.** From an object, center on its verified coordinates and label the position source. From Discover, reuse the current query and overlay just its mappable results. From a direct visit offer a coordinate form and a documented example region.
- **Search.** Accept decimal right ascension (RA) in degrees from 0 inclusive to 360 exclusive, declination (Dec) from −90 to +90 inclusive, and a positive radius in arcseconds. Start at 60 arcseconds and cap this app's initial searches at 600. Draw the actual circle. One degree equals 3600 arcseconds.
- **Controls.** Provide pan, zoom, recenter, coordinate copy, background selection, overlay visibility and **Search this area**. Panning moves the viewer only. Search the displayed circle on explicit submission, cancel obsolete requests and ignore late responses.
- **Layers.** Start with a contextual survey such as DSS2 Red and show its own credit. Draw alert markers above it. Explain that the background may come from another survey and epoch. Never present a background tile as evidence of a change at A or B.
- **Interaction.** A marker selects the same item in the list. A list button centers the marker and opens a detail panel with ID, coordinates, observation time and **Open explorer**. Use a distinct outline for selection. Provide a list for overlapping markers.
- **Fallback.** If WebGL or tiles fail, retain the coordinate search and keyboard-accessible results. Report how many rows lack positions. Dispose of listeners, requests and viewer resources on navigation.

Example internal link — `/map?ra=8.986275&dec=-42.709834&radiusArcsec=5`. Keep viewer field of view separate from search radius. Persist the last submitted region so a shared link can repeat the query. Use spherical separation for distance calculations and test across RA 0°.

**Acceptance check.** A 5-arcsecond search sends radius 5. The same object opens from either its marker or its row. Empty sky, missing coordinates, a failed tile and a rapid second search all leave a usable page.

## 4. Telescope image comparison

Build `ImageComparison.tsx`, `CutoutPanel.tsx`, `src/lib/cutouts.ts` and `src/app/api/cutouts/[sourceId]/route.ts`. Connect them to the existing A/B state. A cutout is a small piece of a telescope image around an alert.

### Two questions need two controls

| Mode | Selection | Panels and captions |
| --- | --- | --- |
| Inspect one alert | A or B | **Science** shows the current exposure. **Template** shows the reference used for subtraction. **Difference** shows the provider's residual image. |
| Compare two dates | A and B in the same band | Show Science A and Science B side by side, earlier first. Let the visitor switch both panels to Difference. Label both times and source IDs. |

A template can combine exposures. Do not call it “yesterday” or substitute it for the earlier observation. The provider's Difference panel belongs to one alert and its template. It is not B minus A.

### Implementation sequence

- [x] Request `r:diaSourceId` with each measurement. Use this identifier for images. The current numeric `Observation.id` is an array position that can change on refresh. The object ID identifies the history as a whole.
- [x] Add **Inspect images** beside the comparison. Open the selected mode with only the visible PNG panels requested. Use separate loading, unavailable, retry and success states for each panel. If an ID is missing, keep the measurement and explain the limitation.
- [x] Show object ID, alert ID, filter, MJD (TAI), image kind and display stretch. Use descriptive alt text and adjacent captions. Preserve aspect ratio. On small screens stack panels or use an A/B toggle with persistent labels.
- [x] Offer independent zoom and reset. For linked zoom, swipe slider or blink comparison, verify a common coordinate grid, orientation, pixel scale and footprint from metadata or a validated registration step. Otherwise show side by side with “Alignment unverified”. Equal pixel dimensions alone cannot establish alignment. *Shown side by side as unverified. Zoom is independent.*
- [ ] For registered views, provide a keyboard-operated slider and manual A/B switch. Make blinking opt-in, slow and stoppable. Disable automatic blinking for reduced motion and pause when the tab is hidden. *Not built. Rotation differed on every date sampled, so views would first need resampling onto a common grid.*
- [x] Offer original FITS downloads where permitted. Include the image kind and source ID in the filename. Keep image, mask, variance and header information intact. Keep PNG previews for visual inspection. Do not subtract contrast-stretched PNGs or derive photometry from screen brightness.
- [x] On any selection change, clear previous captions and pixels together. Abort stale loads. Key the cache by source ID, image kind, format and stretch. Limit simultaneous requests and avoid preloading images for all rows.

**Later research mode.** For quantitative pixel comparison, check coordinate metadata, reproject to a common grid, verify alignment on field sources, match point-spread functions and photometric scales, account for backgrounds and masks, and propagate uncertainties including resampling effects. Record the method and residual checks. If these inputs are missing, keep the comparison visual only.

**Acceptance check.** Two different alert IDs at the same timestamp must open the correct images. If B fails, A remains visible. Changing the band while images load must never pair a previous image with a new caption. The chart and table stay available when the image service is down.

## 5. Advanced scientific analysis

Create `src/lib/analysis.ts` for pure calculations, `AnalysisPanel.tsx` for explanations and `src/lib/export.ts` for downloads. Reuse validated points. Start with a readable summary and put equations, exclusions and assumptions in **How this was calculated**.

### Measurement rules

- The plotted value is signed point-source difference flux relative to a reference, measured in nanojanskys (nJy). Zero and negative fluxes are valid. Missing or nonpositive uncertainties remain unknown.
- Keep observations in MJD (TAI). Display retrieval time separately in UTC. Use an astronomy-aware conversion if adding a calendar view. Keep day zero tied to the earliest valid observation across all filters, even when zooming.
- Calculate in full precision. Round only for display. Keep small nonzero uncertainties legible using scientific notation when necessary. Never infer total brightness, a percentage change in total light or a physical cause from difference flux alone.
- Report sample size, date range, excluded rows and quality information. Gaps reflect missing returned measurements. Alert sampling can favor noticeable changes. Offer forced photometry later as a separately labeled series with its own quality rules. *Built after PR 5: a **Forced readings** switch adds hollow dots, a separate table and a CSV download. Withdrawn and unusable rows are left out and counted, and values under three times their uncertainty are pointed out. They never feed A/B, the statistics or the ranking.*

### Calculations to ship first

Let `f` denote difference flux and `s` its reported uncertainty. Require one object and one filter per calculation. Show a reason whenever a metric is unavailable.

| Output | Calculation | Guardrail |
| --- | --- | --- |
| Elapsed time | `dt = tB − tA` in days | Use chronological A/B order. Flag equal times. |
| Signed change | `df = fB − fA` in nJy | Preserve the sign. Show both original readings. |
| Average rate | `df / dt` in nJy/day | Require positive elapsed time. This describes the interval only. |
| Pair uncertainty estimate | `sqrt(sA² + sB²)` under independent errors | Require two valid uncertainties. When covariance is known use `sqrt(sA² + sB² − 2 covAB)`. Shared references can correlate errors. |
| Standardized change | `df / pairUncertainty` | Require a valid positive denominator and state assumptions. Never present this as proof of variability. |
| Per-band summary | Count, first and last time, median, minimum, maximum, range and median absolute deviation | Show the sample and selected interval. With only one point, suppress scatter and trend claims. |
| Weighted mean | `sum(w × f) / sum(w)` with `w = 1 / s²` | Include only valid weighted rows and report exclusions. Explain independence and selection effects. |

**Regression example from the repository.** The existing i-band test gives A = 7505.587 ± 264.6025 nJy at 61401.1910549014 MJD (TAI) and B = 6897.254 ± 310.97617 nJy at 61405.0899960788. Expected output is −608.333 nJy over 3.898941 days, or approximately −156.025 nJy/day. Under the independent-error assumption, the pair uncertainty is approximately 408.314 nJy and the standardized change is −1.49. The later measurement is lower. These values alone cannot establish why.

### Deeper exploration

1. **Multiple filters.** Add a shared time axis with separate panels for u, g, r, i, z and y. Keep one active band for comparison. Let a time brush update the table, per-band statistics and export scope. Clearly mark selected A/B readings outside the chosen window.
2. **Quality review.** Let users inspect flagged measurements, missing errors and coincident times. Offer an explicit inclusion toggle with counts and undo. Never silently delete points or replace missing observations with zeros.
3. **Candidate outliers.** Show residuals from the selected band's median. For at least ten valid readings and a positive median absolute deviation (MAD), optionally flag values beyond `3 × 1.4826 × MAD`. Label these thresholds as adjustable review heuristics. Flagged points remain visible.
4. **Period search.** Add an optional worker using a validated Lomb–Scargle implementation. Require a finite positive time baseline, enough distinct epochs and a defensible frequency interval. Start with at least 20 distinct epochs as a product safeguard. Show period bounds, frequency grid, sampling window, possible aliases, candidate peaks and a phase-folded plot. Test against irregularly sampled synthetic periodic and noise-only series. Report the false-alarm method and assumptions if calculated. Do not label a peak a confirmed period.
5. **Reproducibility.** Provide **Download selected rows** and **Download all returned rows**. Export CSV with `object_id,source_id,band,mjd_tai,day,psf_flux_njy,psf_flux_err_njy,selection`. Keep unknown values empty. Offer JSON with exact string IDs, source URL, query, retrieval time, filters, exclusions, calculation version and assumptions. Warn spreadsheet users to import ID columns as text.

**Acceptance check.** The example matches the values above even with reversed selection. One point gives no pair. Equal times give no rate. Missing errors suppress uncertainty-dependent metrics. The exported rows reproduce the displayed summary before rounding.

## Shared data layer and storage

### Provider requests

Use the existing server-side Fink base URL `https://api.lsst.fink-portal.org/api/v1`. These are upstream request examples, separate from the application's own routes. Use POST with JSON for queries. Use the documented tag dictionary GET to populate supported choices.

| Purpose | Upstream path | Example request body |
| --- | --- | --- |
| Full returned alert history | `/sources` | `{"diaObjectId":"313761043604045880","columns":"r:diaSourceId,r:midpointMjdTai,r:band,r:psfFlux,r:psfFluxErr,r:ra,r:dec","output-format":"json"}` |
| Recent tag matches | `/tags` | `{"tag":"in_tns","n":"50","columns":"r:diaObjectId,r:diaSourceId,r:midpointMjdTai,r:band,r:psfFlux,r:psfFluxErr,r:ra,r:dec"}` |
| Region search | `/conesearch` | `{"ra":"8.986275","dec":"-42.709834","radius":"5","columns":"r:diaObjectId,r:ra,r:dec,r:midpointMjdTai"}` |
| One image preview | `/cutouts` | `{"diaSourceId":"170050479238676547","kind":"Science"}` |
| Original image | `/cutouts` | `{"diaSourceId":"170050479238676547","kind":"Science","output-format":"FITS"}` |

The cutout example is a standalone documentation example. Always use the selected row's source ID at runtime. Check which columns actually return on each endpoint. If a tag lacks optional fields, omit them or hydrate a small batch of summaries through `/objects` after confirming its schema. Do not fabricate missing values.

### Proposed TypeScript contracts

Extend the existing types without changing the units consumed by the chart.

```ts
import type { Band, Point } from "@/lib/compare"

type Position = { raDeg: number, decDeg: number }
type AlertPoint = Point & {
  sourceId: string | null
  position: Position | null
}
type DiscoveryRow = {
  objectId: string
  sourceId: string | null
  position: Position | null
  mjdTai: number | null
  band: Band | null
  deltaNjy: number | null
  errorNjy: number | null
}
type ImageKind = "Science" | "Template" | "Difference"
type DataResult<T> =
  | { status: "ok", data: T, fetchedAt: string, skipped: number }
  | { status: "empty", fetchedAt: string }
  | { status: "invalid" | "unavailable" | "limited", retryAt?: number }
```

**Protect long IDs.** An ordinary JSON parse can round an unquoted 64-bit integer before a normalizer sees it. Inspect the raw payload in development. If numbers arrive unquoted, read the response as text and use a lossless parser that preserves integer tokens for IDs. Converting an already rounded number to a string cannot recover the original. Include tests for adjacent long IDs. Keep local chart indexes separate from persistent identifiers.

**Request policy.** Start with the existing 20-second timeout and 15-minute production history cache. Try a five-minute discovery cache. Bound cache size, key entries by endpoint and normalized parameters, share concurrent identical requests and retain provider-wide cooldown on HTTP 429. Respect Retry-After. Validate upstream status, expected content, byte limits and required fields before caching. Use only fixed provider hosts, known fields and allowlisted image options. Keep UI error messages readable.

| Need | Initial design | When to expand |
| --- | --- | --- |
| Browse public observations | Fetch only the requested subset and keep bounded temporary caches | Use shared cache and rate limits across multiple production instances |
| Save favorites | Store object IDs and preferences in the visitor's browser with a clear-all option | Add authenticated storage for cross-device synchronization |
| Share a result | Encode stable IDs, view and filter in a URL | Offer a versioned export for a fixed data snapshot because later queries can change |
| Large studies | Keep interactive requests small | Review Fink Data Transfer and hosting costs before ingesting bulk data |

A database, user accounts, a paid AI service and a local mirror of survey imagery are unnecessary for the proposed first release. Review provider usage terms, image credits and hosting bandwidth before public deployment.

## Build, verification and release

### Suggested pull requests

- [x] **PR 1** — Parameterized loader, lossless IDs, cache isolation, navigation, object search and dynamic page. Preserve the root example.
- [x] **PR 2** — Discovery feed, grouped results, filters, source links, URL restoration and failure states. *Coordinate search and **Locate on map** arrived with PR 3. The optional ranking was added after PR 5.*
- [x] **PR 3** — Sky viewer, coordinate validation, on-demand region query, accessible list and map fallback.
- [x] **PR 4** — Shared A/B links, image panels and FITS access. Enable overlays only after alignment checks. *No overlays. Images from different dates are not aligned.*
- [x] **PR 5** — Statistics, worked regression, time selection and CSV/JSON exports. Ship optional period analysis separately after scientific validation. *Also includes the shared filter panels and outlier review. Forced photometry was added later. Period search is not built.*

Use Node.js 24 and npm 11 as documented in this repository. From the project root, run `npm ci` and `npm run dev`. Before merging each change, run the existing offline checks and production build.

```sh
npm test
npm run lint
npm run typecheck
npm run build
```

Run `npm start` and then `npm run smoke` in another terminal for the optional live check. Set `CHROMIUM_PATH` if required. Keep live service calls out of automated offline tests. Keep synthetic observations inside tests. Discuss new endpoints and scientific interpretations as described in `CONTRIBUTING.md`.

| Regression risk | Test before release |
| --- | --- |
| Wrong object, rounded ID or stale request | Alternate two IDs, reverse response order and compare exact links and image requests. |
| Excess requests | Switch filters, select points, change table pages and pan the map. Verify only explicit data actions initiate new archive queries. |
| Partial or invalid data | Mock HTTP 429, timeout, bad JSON, an empty array, invalid rows, missing coordinates and one failed image. |
| Misleading interpretation | Check signed flux, missing errors, repeated timestamps, no cross-band pairs and no automatic discovery claims. |
| Accessibility | Complete the full journey with keyboard only, then by touch. Verify visible focus, screen-reader labels, zoom and reduced motion. *Partly automated in `scripts/smoke-access.mjs`. A screen reader and a real phone are still untested.* |
| Public deployment | Check attribution, data reuse, request and response limits, cache isolation, mobile screenshots and rollback to the example explorer. |

**Final demonstration.** Start in Discover, open a result, locate it on the map, return to the light curve, select A and B, inspect images, export the selected filter and reopen a shared link in a clean browser. Confirm each ID against Fink. Verify a visitor can still compare measurements if the map or images fail. *Automated in `scripts/smoke-journey.mjs`, except the map failure, which is in `scripts/smoke-map.mjs`.*

## Technical references

- [Fink object and source queries](https://doc.lsst.fink-broker.org/services/api/diaobjectid/) and [tag searches](https://doc.lsst.fink-broker.org/services/api/tagsearch/) explain how discovery results relate to individual histories.
- [Fink region search](https://doc.lsst.fink-broker.org/services/api/conesearch/) and [Aladin Lite catalog overlays](https://aladin.cds.unistra.fr/AladinLite/doc/API/examples/cat-custom-shape/) cover the map integration.
- [Fink image data](https://doc.lsst.fink-broker.org/services/api/imagesearch/) documents alert-specific previews and FITS files.
- [Fink photometry](https://doc.lsst.fink-broker.org/data/photometry/) and [known issues](https://doc.lsst.fink-broker.org/data/issues/) provide context for measurement choices.
- [Astropy Lomb–Scargle guide](https://docs.astropy.org/en/stable/timeseries/lombscargle.html) covers frequency selection, aliases and false-alarm interpretation.
- [Fink query guidance](https://doc.lsst.fink-broker.org/services/api/tips/) and [Data Transfer](https://doc.lsst.fink-broker.org/services/data_transfer/) cover efficient interactive and bulk access.

## Prompt for a coding assistant

> Read this roadmap, README.md and CONTRIBUTING.md. Inspect the current code and start with the first unchecked pull request. Preserve the working example and existing visual style. Implement the selected milestone end to end, including accessible mobile behavior, real provider integration where applicable, empty states and offline regression tests. Never replace missing observations with demo values. Run the repository checks, list changed files, state which integrations were verified live and identify any remaining limitations. Mark a milestone complete only when its acceptance checks pass.
