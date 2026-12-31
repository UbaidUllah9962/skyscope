import { expect, test } from "vitest";
import { axes } from "./axes";
import { groupPoints } from "./compare";

test("labels the reference line 0, not −0, when every flux is positive", () => {
  const [{ rows }] = groupPoints(
    [1, 2].map((mjdTai) => ({
      mjdTai,
      band: "i" as const,
      deltaNjy: mjdTai * 3000,
      errorNjy: null,
      sourceId: null,
    })),
  );
  const { yticks } = axes(rows, false, false);
  expect(Object.is(yticks[0], 0)).toBe(true);
});
