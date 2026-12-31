// Opt-in browser test of a whole visit: find an object, map it, compare two
// readings, see their images, export them and share the link. Like smoke.mjs,
// it uses real Fink data and needs a running production server.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { launch } from "./browser.mjs";

const base = process.env.BASE_URL || "http://localhost:3000";
const example = "313761043604045880";
const browser = await launch();

async function visitor() {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
  });
  context.setDefaultTimeout(30000);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { page, errors };
}
const results = (page) => page.locator(".results").innerText();
const button = (page, name) => page.getByRole("button", { name, exact: true });

async function csv(page) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /^All returned rows \(CSV/ }).click(),
  ]);
  const [head, ...lines] = (await readFile(await file.path(), "utf8"))
    .trimEnd()
    .split("\r\n");
  const names = head.split(",");
  return lines.map((line) =>
    Object.fromEntries(line.split(",").map((v, i) => [names[i], v])),
  );
}
// Asks Fink directly, so the check doesn't trust this app's own server.
async function fromFink(objectId) {
  const response = await fetch(
    "https://api.lsst.fink-portal.org/api/v1/sources",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diaObjectId: objectId,
        columns: "r:diaObjectId,r:diaSourceId",
        "output-format": "json",
      }),
      signal: AbortSignal.timeout(30000),
    },
  );
  assert.equal(response.status, 200, "Fink answered " + response.status);
  return response.text();
}

try {
  const { page, errors } = await visitor();

  // Discover, then the map, then that object's own page.
  await page.goto(base + "/discover?n=10");
  const listed = page.getByRole("link", { name: /^Locate on map/ }).first();
  const found = (await listed.getAttribute("href")).match(/object=(\d+)/)[1];
  await listed.click();
  await page.locator(".sky-side h3", { hasText: found }).waitFor();
  await page.locator(".sky-side").getByText("Open explorer").click();
  await page.waitForURL(base + "/objects/" + found);
  await page.locator(".dot").first().waitFor();
  const received = (await fromFink(found)).match(/"r:diaObjectId":\s*"?\d+/g);
  assert(
    received.every((text) => text.endsWith(found)),
    "Fink should know this object by the same ID",
  );
  await page.goBack();
  await page.locator(".sky-side h3", { hasText: found }).waitFor();
  await page.goBack();
  await listed.waitFor();
  assert.equal(page.url(), base + "/discover?n=10");
  console.log("ok   Discover to map to object, and back");

  // A new object may have one reading, so compare readings of the example.
  await page.getByLabel(/object ID/i).fill(example);
  await button(page, "Open").click();
  await page.waitForURL(base + "/objects/" + example);
  await page.locator("button[data-band=r]").click();
  await page.locator("tbody tr").nth(5).locator(".choose.A").click();
  await page.locator("tbody tr").nth(1).locator(".choose.B").click();
  const chosen = await results(page);
  const [a, b] = ["a", "b"].map((k) => new URL(page.url()).searchParams.get(k));
  assert(a && b && a !== b, "the address should name both readings");

  await page.getByRole("button", { name: "Inspect images" }).click();
  await page.waitForFunction(() => {
    const images = [...document.querySelectorAll(".cutout img")];
    return images.length === 2 && images.every((i) => i.naturalWidth > 0);
  });
  assert.equal(await results(page), chosen);
  console.log("ok   compare two readings and see their images");

  await page.getByRole("button", { name: "Analyze" }).click();
  await page.locator(".lanes svg").waitFor();
  const rows = await csv(page);
  const raw = await fromFink(example);
  assert(rows.length > 100);
  for (const row of rows) {
    assert.equal(row.object_id, example);
    assert(raw.includes(row.source_id), row.source_id + " is not in Fink");
  }
  const marked = (slot) =>
    rows.find((row) => row.selection.split(/\W/).includes(slot))?.source_id;
  assert.deepEqual([marked("A"), marked("B")], [a, b]);
  console.log("ok   export the readings, with IDs that match Fink");

  const shared = page.url();
  const other = await visitor();
  await other.page.goto(shared);
  await other.page.locator(".results").waitFor();
  assert.equal(await results(other.page), chosen);
  console.log("ok   open the shared link in a clean browser");

  // The measurements must not depend on the images.
  const blocked = await visitor();
  await blocked.page.route("**/api/cutouts/**", (route) => route.abort());
  await blocked.page.goto(shared.replace("view=analysis", "view=images"));
  await blocked.page.locator(".cutout").first().waitFor();
  assert.equal(await results(blocked.page), chosen);
  await blocked.page.locator("tbody tr").nth(8).locator(".choose.A").click();
  assert.notEqual(await results(blocked.page), chosen);
  console.log("ok   keep comparing when images fail");

  assert.deepEqual(
    [...errors, ...other.errors, ...blocked.errors],
    [],
    "page errors",
  );
} finally {
  await browser.close();
}
console.log("Journey checks passed.");
