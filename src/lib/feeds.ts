import { createArchive, fink, parseRows } from "./archive";
import { cutoutBody, readCutout, type Cutout } from "./cutouts";
import {
  groupAlerts,
  normalizeAlerts,
  normalizeTags,
  requestBody,
} from "./discovery";
import { forcedBody, readForced } from "./forced";
import { historyBody, readHistories } from "./ranking";
import { readRegion, regionBody } from "./sky";

export const loadFeed = createArchive({
  path: "/tags",
  body: requestBody,
  read: (text) => {
    const { alerts, skipped } = normalizeAlerts(parseRows(text));
    return {
      objects: groupAlerts(alerts),
      alerts: alerts.length,
      returned: alerts.length + skipped,
      skipped,
    };
  },
  ttl: process.env.NODE_ENV === "production" ? 300000 : 0,
  provider: fink,
});
// The full histories of up to 50 listed objects, loaded only for a ranking.
export const loadHistories = createArchive({
  path: "/sources",
  body: historyBody,
  read: readHistories,
  ttl: process.env.NODE_ENV === "production" ? 900000 : 0,
  limit: 20,
  // Fifty well-observed objects can pass the usual 8 MB.
  maxBytes: 16_000_000,
  provider: fink,
});
export const loadRegion = createArchive({
  path: "/conesearch",
  body: regionBody,
  read: readRegion,
  ttl: process.env.NODE_ENV === "production" ? 300000 : 0,
  // One circle can hold thousands of objects.
  limit: 20,
  provider: fink,
});
export const loadCutout = createArchive({
  path: "/cutouts",
  body: cutoutBody,
  read: (_text, query: Cutout, bytes) => readCutout(bytes, query),
  ttl: process.env.NODE_ENV === "production" ? 3600000 : 0,
  limit: 200,
  maxBytes: 1_000_000,
  provider: fink,
});
// Forced readings, loaded only when a visitor turns them on.
export const loadForced = createArchive({
  path: "/fp",
  body: forcedBody,
  read: readForced,
  ttl: process.env.NODE_ENV === "production" ? 900000 : 0,
  provider: fink,
});
// The dictionary of feeds changes rarely.
export const loadTags = createArchive({
  path: "/tags",
  read: (text) => ({ tags: normalizeTags(JSON.parse(text)) }),
  ttl: 3600000,
  maxBytes: 500_000,
  provider: fink,
});
