# SkyScope

**Explore the universe through real astronomical data.**

SkyScope is an open-source astronomy platform for exploring real telescope observations, visualizing light curves, and analyzing changes in the night sky.

## What changed in the sky?

Explore [Rubin object 313761043604045880](https://lsst.fink-portal.org/313761043604045880)
in one telescope filter at a time. A Next.js App Router server component fetches
the observations. The chart and table share one validated set of points.
The header is an original illustration.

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

Pick a filter, then tap two points or use the table's A and B buttons. A is always
the earlier observation. For the chart, Tab to a point and use the left and right
arrow keys, Home or End. Press Enter or Space to select. Escape dismisses the
tooltip. All rows are also reachable through the table, including coincident
measurements. Reset restores the newest pair in the current filter.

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
The server posts one fixed string ID and four fixed fields to the sources
endpoint. It validates finite numbers and known filters before sorting by time.
A successful response is reused for 15 minutes per production process.
Concurrent loads share a request. HTTP 429 pauses requests in that process
for the provided retry interval, or one minute if none is supplied. Other
failures pause requests for 30 seconds. If a refresh fails, the last good result
stays on screen with its original retrieval time and a notice that the data is
older.
Development requests have no persistent success cache. The app does not poll.

This prototype is for one object. For a multi-instance public service use a
shared cache and rate limits at the hosting layer. Check the provider's
current data and image reuse terms before redistribution. The MIT license
applies to this project's code. Observations and third-party dependencies
retain their own terms. See [CONTRIBUTING.md](CONTRIBUTING.md).

To run the optional live browser checks, start the production server on port
3000 and run `npm run smoke` in another terminal. Set `CHROMIUM_PATH` if
Chromium is installed somewhere other than `/usr/bin/chromium`.
