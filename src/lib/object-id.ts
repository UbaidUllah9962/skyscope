export const exampleId = "313761043604045880";

// Rubin IDs are signed 64-bit integers. Compare them as text because a
// JavaScript number would round the last digits.
const largest = "9223372036854775807";
export function parseObjectId(value: string): string | null {
  const id = value.trim();
  if (!/^[1-9][0-9]{0,18}$/.test(id)) return null;
  return id.length === largest.length && id > largest ? null : id;
}
export const sourceUrl = (id: string) => "https://lsst.fink-portal.org/" + id;
export const objectPath = (id: string) => "/objects/" + id;
