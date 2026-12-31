import { createArchive, fink, parseRows } from "./archive";
import {
  groupAlerts,
  normalizeAlerts,
  normalizeTags,
  requestBody,
} from "./discovery";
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
export const loadRegion = createArchive({
  path: "/conesearch",
  body: regionBody,
  read: readRegion,
  ttl: process.env.NODE_ENV === "production" ? 300000 : 0,
  // One circle can hold thousands of objects.
  limit: 20,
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
