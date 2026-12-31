import { expect, test } from "vitest";
import { exampleId, objectPath, parseObjectId, sourceUrl } from "./object-id";

test("accepts a trimmed decimal ID and keeps every digit as a string", () => {
  expect(parseObjectId("  313761043604045881\n")).toBe("313761043604045881");
  expect(parseObjectId("9223372036854775807")).toBe("9223372036854775807");
});
test.each([
  "",
  "   ",
  "abc",
  "0",
  "007",
  "-5",
  "1.5",
  "1e18",
  "3137 6104",
  "313761043604045880x",
  "٣١٣",
  "9223372036854775808",
  "10000000000000000000",
])("rejects %j", (value) => {
  expect(parseObjectId(value)).toBeNull();
});
test("builds links from the exact ID", () => {
  expect(sourceUrl(exampleId)).toBe(
    "https://lsst.fink-portal.org/313761043604045880",
  );
  expect(objectPath("313761043604045881")).toBe("/objects/313761043604045881");
});
