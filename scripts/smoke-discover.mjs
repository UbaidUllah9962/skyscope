// Opt-in live check of the Discover page. Start a production server first.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const base = process.env.BASE_URL || "http://localhost:3000";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 900 },
  });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const rows = page.locator(".found tbody tr");
  const ids = () => page.locator(".found tbody th").allInnerTexts();

  await page.goto(base + "/");
  await page.getByRole("link", { name: "Discover more objects" }).click();
  await page.waitForURL("**/discover");
  await rows.first().waitFor();
  assert.equal(await page.title(), "Discover · SkyScope");
  assert.equal(await page.locator("h1").count(), 1);

  // Choose a smaller sample with an inclusive date range.
  const day = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  await page.locator("select[name=n]").selectOption("25");
  await page.getByLabel(/First day/).fill("2026-12-01");
  await page.getByLabel(/Last day/).fill(day);
  await page.getByRole("button", { name: "Show alerts" }).click();
  await page.waitForURL("**/discover?*n=25*");
  await page.getByText("up to " + day).waitFor();
  await rows.first().waitFor();
  assert.ok((await rows.count()) <= 25);
  assert.equal(await page.getByLabel(/Last day/).inputValue(), day);

  // Sorting and filtering stay local. Back restores them.
  const requests = [];
  page.on("request", (r) => {
    if (["fetch", "xhr"].includes(r.resourceType())) requests.push(r.url());
  });
  await page.locator(".local select").selectOption("high");
  await page.waitForURL("**sort=high*");
  await page.locator(".local button[data-band]").first().click();
  await page.waitForURL("**band=*");
  await page.locator(".local button[aria-pressed=true]").waitFor();
  assert.deepEqual(requests, []);
  const listed = await ids();
  const url = page.url();
  await rows
    .first()
    .getByRole("link", { name: /light curve/ })
    .click();
  await page.waitForURL("**/objects/" + listed[0]);
  await page.locator(".dot").first().waitFor();
  await page.goBack();
  await page.waitForURL(url);
  await rows.first().waitFor();
  assert.deepEqual(await ids(), listed);
  assert.equal(await page.locator(".local select").inputValue(), "high");

  // Problems explain themselves instead of reporting zero alerts.
  await page.goto(base + "/discover?from=2026-02-30");
  await page.getByText("Enter dates that exist").waitFor();
  await page.goto(base + "/discover?tag=not_a_feed");
  await page.getByText("doesn’t offer a feed").waitFor();
  await page.goto(base + "/discover?from=2035-01-01");
  await page.getByText("No matching alerts were returned").waitFor();
  await page.getByRole("link", { name: "Clear filters" }).click();
  await rows.first().waitFor();
  for (const width of [1440, 1024, 860, 768, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 820 });
    await page.waitForTimeout(120);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Discover overflow at " + width,
    );
  }
  assert.deepEqual(errors, []);
  console.log("Discover checks passed.");
} finally {
  await browser.close();
}
