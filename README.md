# SkyScope

**Explore the universe through real astronomical data.**

SkyScope is an open-source astronomy platform for exploring real telescope observations, visualizing light curves, and analyzing changes in the night sky.

## What changed in the sky?

Open any Rubin object by its ID and explore it in one telescope filter at a time.
The home page shows [object 313761043604045880](https://lsst.fink-portal.org/313761043604045880)
as an example. A Next.js App Router server component fetches the observations.
The chart and table share one validated set of points. The header is an original
illustration.

![The brightness chart and comparison](docs/explorer.png)

## Run locally

Use Node.js 24 LTS (tested with 24.22.3) and npm 11. No account, API key or
database is required. Internet access to the Fink API is required to view data.
From this directory run

```sh
npm ci
npm run dev
```

Open http://localhost:3000. For a production server use `npm run build` and
`npm start`. The server respects standard HTTP proxy environment variables.
Fonts and header artwork are served locally.

## Explore

Open **Discover** to browse objects with recent alerts. Choose a Fink feed, up to
50 alerts and optional first and last days. Filtering, sorting and paging work
within the returned objects without a new request, and the page URL keeps them.

**Rank by change** orders the listed objects by how much each one changed in one
filter. It loads their full histories in one request, only when you press it.
Switching filters doesn't send another. By default it compares each object's
latest reading with its last one from an earlier night, at least half a day
before. Choose **Reading before** to compare the latest two instead. These are
often less than an hour apart, so they can mostly show measurement noise.
Objects without two such readings are counted and left out. A large
change isn't a sign of a discovery.

Open **Sky map** to search a circle of up to 600 arcseconds by right ascension
and declination, in decimal degrees. Discover results and single objects can also
be located there. Moving the map never sends a request. **Search this area** does.
Every marker is also in the list below the map, which keeps working if the map
or its background can't load. The background is an older survey, not Rubin data.
With the map focused, the arrow keys move it and plus and minus zoom.

Paste an object ID into the search box, or go to `/objects/<object ID>`. The page
URL records the filter and the two chosen observations, so copying it shares the
comparison. If a shared observation is no longer returned, the page says which
one is missing and offers the latest pair.

Pick a filter, then tap two points or use the table's A and B buttons. A is always
the earlier observation. For the chart, Tab to a point and use the left and right
arrow keys, Home or End. Press Enter or Space to select. Escape dismisses the
tooltip. All rows are also reachable through the table, including coincident
measurements. Reset restores the newest pair in the current filter.

**Inspect images** opens the small telescope images behind A and B. Compare the
two dates, or see one alert's science, template and difference images. Each date
has its own rotation, so the panels are not aligned and there is no overlay or
slider. Contrast is set per image, so use the measurements or the original FITS
files, not screen brightness, to compare light.

**Analyze** shows every filter on shared scales, the change from A to B with its
estimated uncertainty, and a summary of the current filter. Drag across the chart
or type days to narrow the statistics, the table and the downloads. An optional
check flags readings far from the median. Nothing is left out unless you ask.
**How this was calculated** lists each formula and assumption. CSV and JSON
downloads keep full precision. Their `selection` column says which rows were
`selected` and which were `A` or `B`. Import ID columns as text in a spreadsheet.

**Forced readings**, a switch on the chart, adds a second series as hollow dots.
Each one measures the light at the object's fixed position, whether or not
anything was detected in that image. They have their own table and CSV download,
which show the alert reading of the same moment when there is one. The two can
differ, so forced readings are never used for A and B, the statistics or the
ranking. Values under three times their uncertainty are pointed out, and readings
Rubin has withdrawn are left out and counted. The address keeps the switch on.

**About** explains the terms, what may be missing, the formulas, the credits and
what visitors' browsers load from other sites.

Day zero uses the earliest valid observation across all bands. Times are in
MJD (TAI). Flux is the signed point-source measurement in the difference image,
in nanojanskys. Reported uncertainties are displayed individually. A difference
between two values cannot determine its cause or establish statistical significance.
Error bars can be smaller than the dots at the full chart scale.

## Checks

```sh
npm test
npm run lint
npm run typecheck
npm run build
```

GitHub runs these four on every push to `main` and on every pull request. See
`.github/workflows/checks.yml`.

The test suite uses mocked HTTP responses. See `src/lib/fink.test.ts` for
synthetic edge cases and the two real readings from the build guide.

For a separate live smoke test, run the production server and open the page.
Use **View original observations** to check the ID and compare a few times,
bands, difference fluxes and uncertainties against Fink. Switch bands and page
through the table with the browser network panel open. No new data requests
should occur. Check at 360 px and at 200% zoom.

## Data and deployment

[Vera C. Rubin Observatory](https://rubinobservatory.org/explore/how-rubin-works/alerts)
alerts via [Fink](https://doc.lsst.fink-broker.org/services/api/diaobjectid/).
The server checks that the ID is a positive 64-bit integer, then posts it as a
string with a fixed list of fields to the sources endpoint. Fink returns source IDs as
bare numbers, so they are read from the original digits to avoid rounding. The
server validates finite numbers and known filters before sorting by time.
A successful response is reused for 15 minutes per production process, for up
to 50 recently opened objects. Discover results are reused for 5 minutes and the
list of feeds for an hour. Concurrent identical loads share a request, and a
response over 8 MB is rejected. HTTP 429 pauses all requests in that process for
the provided retry interval, or one minute if none is supplied. Other failures
pause that request for 30 seconds. If a refresh fails, the last good result stays
on screen with its original retrieval time and a notice that the data is older.

Discover uses Fink's tags endpoint. Fink treats its stop date as exclusive, so
the server asks for the day after the chosen last day. A limited result is a
sample, not a count of discoveries. A ranking asks the sources endpoint for up to
50 objects at once, which took about 7 seconds and 3 MB when tested. That
response may be up to 16 MB. The server keeps only the readings it compares, for
15 minutes.

The map uses Fink's conesearch endpoint, which returns the latest alert of each
object in the circle. Results are reused for 5 minutes. Fink doesn't apply its own
row limit exactly, so the server doesn't send one.

Forced readings come from Fink's fp endpoint through `/api/forced/<object ID>`,
only when a visitor turns them on. They are reused for 15 minutes. Fink has none
from before February 17, 2026.

Images come from Fink's cutouts endpoint through `/api/cutouts/<alert ID>`, which
accepts only known image kinds, contrasts and formats. Fink sends an empty file
when it has no image, and the server turns that into a 404. Images are reused for
an hour on the server and a day in the browser.

The map viewer is [Aladin Lite](https://aladin.cds.unistra.fr/) 3.9.5 by CDS, under
the LGPL-3.0-or-later license. It loads only on the map page, and its usage
reporting is turned off. Visitors' browsers download background images directly
from `alasky.cds.unistra.fr`. The version is pinned because
`src/lib/sky-viewer.ts` relies on a few of its internals.

Development requests have no persistent success cache. The app does not poll.

For a multi-instance public service use a shared cache and rate limits at the
hosting layer. Check the provider's current data and image reuse terms before
redistribution. The MIT license applies to this project's code. Observations and
third-party dependencies retain their own terms. See [CONTRIBUTING.md](CONTRIBUTING.md).

To run the optional live browser checks, start the production server on port
3000 and run `npm run smoke` in another terminal. Set `CHROMIUM_PATH` if
Chromium is installed somewhere other than `/usr/bin/chromium`, and `BASE_URL` if
the server is not at `http://localhost:3000`.

The checks also run in Firefox and in WebKit, the engine behind Safari. Run
`npx playwright-core install firefox webkit` once, then set `SMOKE_BROWSER` to
`firefox` or `webkit`. `scripts/smoke-journey.mjs` follows one whole visit, and
`scripts/smoke-access.mjs` checks headings, names, keyboard focus, touch targets
and 200% zoom on every page. Neither replaces trying a real phone and a screen
reader before a release.
