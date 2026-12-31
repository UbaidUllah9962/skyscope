// Opt-in browser test of the forced readings. Like smoke.mjs, it uses real
// Fink data and needs a running production server.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { launch } from "./browser.mjs";

const base = process.env.BASE_URL || "http://localhost:3000";
const id = "313761043604045880";
const object = base + "/objects/" + id;

// Ask Fink directly, so the page is compared with the source.
const answer = await fetch("https://api.lsst.fink-portal.org/api/v1/fp", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    diaObjectId: id,
    columns: "r:diaForcedSourceId,r:band,r:midpointMjdTai,r:psfFlux",
    "output-format": "json",
  }),
  signal: AbortSignal.timeout(30000),
});
assert.equal(answer.status, 200);
const source = await answer.json();
const inBand = (band) => source.filter((r) => r["r:band"] === band).length;
assert.ok(inBand("i") > 25, "the example has forced i readings");

const browser = await launch();
try {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 1366, height: 900 },
  });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const calls = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/forced/")) calls.push(r.url());
  });
  const toggle = page.getByRole("switch", { name: "Forced readings" });
  const dots = page.locator(".forced-dot");
  const panel = page.locator("section[aria-labelledby=forced]");
  const text = (selector) => page.locator(selector).first().innerText();

  // Nothing loads until it's asked for.
  await page.goto(object + "?band=i", { waitUntil: "networkidle" });
  await page.locator(".dot").first().waitFor();
  assert.equal(await toggle.getAttribute("aria-checked"), "false");
  assert.equal(calls.length, 0);
  assert.equal(await panel.count(), 0);
  const alerts = await page.locator(".dot").count();
  const results = await text(".results");

  await toggle.press("Enter");
  await panel.waitFor();
  assert.equal(calls.length, 1);
  assert.match(page.url(), /forced=1/);
  assert.equal(await dots.count(), inBand("i"));
  assert.equal(await panel.locator(".count").innerText(), String(inBand("i")));
  assert.equal(await page.locator(".dot").count(), alerts, "alerts unchanged");
  assert.equal(await text(".results"), results, "comparison unchanged");

  // A forced reading shows its values but can't become A or B.
  const free = await page.evaluate(() => {
    for (const node of document.querySelectorAll(".forced-dot")) {
      const box = node.querySelector(".point").getBoundingClientRect();
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2;
      if (document.elementFromPoint(x, y)?.closest(".forced-dot") === node)
        return { x, y };
    }
    return null;
  });
  assert.ok(free, "some forced reading isn't under an alert dot");
  await page.mouse.click(free.x, free.y);
  assert.match(await page.getByRole("tooltip").innerText(), /Forced reading/);
  assert.equal(await text(".results"), results);
  await page.mouse.move(2, 2);
  await page.touchscreen.tap(free.x, free.y);
  assert.match(await page.getByRole("tooltip").innerText(), /Forced reading/);
  assert.equal(await text(".results"), results);

  // The table pages through every reading.
  assert.equal(await panel.locator("tbody tr").count(), 25);
  await panel.getByRole("button", { name: "Next page" }).press("Enter");
  assert.match(await panel.locator(".page").innerText(), /26–/);

  // The download has every filter and keeps the long IDs exact.
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    panel.getByRole("button", { name: /CSV/ }).press("Enter"),
  ]);
  assert.equal(file.suggestedFilename(), `skyscope_${id}_forced.csv`);
  const lines = (await readFile(await file.path(), "utf8")).trim().split("\n");
  assert.equal(lines.length, source.length + 1);
  assert.ok(lines.slice(1).every((l) => /^\d{18},\d{15,},[ugrizy],/.test(l)));

  // Another filter uses the readings that are already here.
  const other = ["r", "g", "z"].find((b) => inBand(b) > 0);
  await page.locator(`button[data-band=${other}]`).press("Enter");
  await page.waitForFunction(
    (n) => document.querySelectorAll(".forced-dot").length === n,
    inBand(other),
  );
  assert.equal(calls.length, 1);
  assert.match(page.url(), /forced=1/);

  // Off and on again doesn't ask twice.
  await toggle.press("Enter");
  assert.equal(await dots.count(), 0);
  assert.doesNotMatch(page.url(), /forced/);
  await toggle.press("Enter");
  assert.equal(await dots.count(), inBand(other));
  assert.equal(calls.length, 1);

  for (const width of [1280, 960, 720, 390, 320]) {
    await page.setViewportSize({ width, height: 820 });
    await page.waitForTimeout(180);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `no sideways scrolling at ${width}`,
    );
  }

  // A shared link opens with them on.
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(object + "?band=i&forced=1");
  await panel.waitFor();
  assert.equal(await toggle.getAttribute("aria-checked"), "true");

  // A failure leaves the chart usable, and Retry recovers.
  let broken = true;
  await page.route("**/api/forced/**", (route) =>
    broken
      ? route.fulfill({ status: 503, json: { error: "down", retryAt: null } })
      : route.continue(),
  );
  await page.goto(object + "?band=i&forced=1");
  const status = page.locator(".forced-status");
  await status.getByRole("button", { name: "Retry" }).waitFor();
  assert.equal(await page.locator(".dot").count(), alerts);
  assert.equal(await panel.count(), 0);
  broken = false;
  await status.getByRole("button", { name: "Retry" }).press("Enter");
  await panel.waitFor();

  // A bad ID is refused without asking Fink.
  assert.equal((await fetch(base + "/api/forced/abc")).status, 400);
  assert.deepEqual(errors, []);
  console.log("Forced readings checks passed.");
} finally {
  await browser.close();
}
