// Opt-in integration smoke test. Start a production server locally first.
// This is separate from the offline unit tests because it uses real Fink data.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const base = process.env.BASE_URL || "http://localhost:3000";
const example = "313761043604045880";
const second = "313853517401948185";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 1366, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + "/", {
    waitUntil: "networkidle",
    timeout: 60000,
  });
  await page.locator(".dot").first().waitFor({ timeout: 10000 });
  assert.equal(
    await page.locator(".original").getAttribute("href"),
    "https://lsst.fink-portal.org/313761043604045880",
  );
  const requests = [];
  page.on("request", (r) => {
    if (["fetch", "xhr"].includes(r.resourceType())) requests.push(r.url());
  });
  const active = page.locator(".filters button[aria-pressed=true]");
  for (const filter of await page.locator(".filters>button").all()) {
    await filter.click();
    const total = Number(await active.locator("span").innerText());
    await page.waitForFunction(
      (n) => document.querySelectorAll(".dot").length === n,
      total,
    );
    assert.equal(await page.locator("tbody tr").count(), Math.min(25, total));
    assert.equal(await page.locator(".count").innerText(), String(total));
  }
  await page.locator("button[data-band=i]").click();
  await page.locator(".dot").first().waitFor();
  const initial = await page.locator(".results").innerText();
  await page.locator(".dot").first().click();
  assert.notEqual(await page.locator(".results").innerText(), initial);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Reset").click();
  await page.getByRole("switch").click();
  assert.equal(
    await page.getByRole("switch").getAttribute("aria-checked"),
    "true",
  );
  await page.locator(".plot-inner").focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  assert.notEqual(await page.locator(".results").innerText(), initial);
  assert.ok(await page.getByRole("tooltip").isVisible());
  await page.keyboard.press("Escape");
  await button("Reset").click();
  await page.locator("tbody tr").first().locator(".choose.A").press("Enter");
  assert.match(
    await page.locator(".warning").innerText(),
    /different measurement/,
  );
  await page.locator("tbody tr").nth(3).locator(".choose.A").press("Enter");
  await button("Next page").press("Enter");
  await page.locator("tbody tr").nth(1).locator(".choose.B").press("Enter");
  const times = await page.locator(".mjd").allTextContents();
  assert.ok(parseFloat(times[0]) <= parseFloat(times[1]));
  await button("Reset").press("Enter");
  assert.equal(await page.locator(".results").innerText(), initial);
  assert.match(await page.locator(".page").innerText(), /1–25/);
  for (const width of [1280, 1024, 960, 720, 640, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 820 });
    await page.waitForTimeout(180);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Overflow at " + width,
    );
    assert.ok(await button("Next page").isVisible());
  }
  await page.locator(".dot").first().tap();
  assert.notEqual(await page.locator(".results").innerText(), initial);
  assert.ok(await page.getByRole("tooltip").isVisible());
  assert.deepEqual(requests, []);

  // Shared links restore the selection, and never swap in another pair.
  await page.setViewportSize({ width: 1366, height: 900 });
  const results = () => page.locator(".results").innerText();
  const ready = () => page.locator(".dot").first().waitFor({ timeout: 30000 });
  const shared = await results();
  const link = new URL(page.url());
  assert.deepEqual([...link.searchParams.keys()], ["band", "a", "b"]);
  await page.goto(link.href);
  await ready();
  assert.equal(await results(), shared);
  link.searchParams.set("b", "1");
  await page.goto(link.href);
  await ready();
  assert.match(
    await page.locator(".missing").innerText(),
    /Observation B \(1\) is not in/,
  );
  assert.equal(await page.locator(".results").count(), 0);
  await button("Use latest pair").click();
  assert.equal(await results(), initial);
  await page.locator(".filters button[data-band=g]").click();
  assert.equal(new URL(page.url()).search, "?band=g");
  await page.getByRole("link", { name: "SkyScope", exact: true }).click();
  await page.waitForFunction(() => !location.search);
  await page
    .locator(".filters button[data-band=i][aria-pressed=true]")
    .waitFor();
  assert.equal(await results(), initial);

  // Search by ID, open a second object, then go back.
  const input = page.getByLabel("Rubin object ID", { exact: true });
  const isObject = async (id) => {
    await page.waitForURL("**/objects/" + id + "*");
    await page.waitForFunction(
      (id) => document.querySelector("#number")?.textContent === id,
      id,
    );
    await ready();
    await page.waitForFunction((id) => document.title.includes(id), id);
    assert.equal(await page.locator("h1").count(), 1);
    assert.equal(
      await page.locator(".original").getAttribute("href"),
      "https://lsst.fink-portal.org/" + id,
    );
  };
  await input.fill("31376x");
  await input.press("Enter");
  assert.match(
    await page.locator("#object-id-error").innerText(),
    /digits only/,
  );
  assert.equal(new URL(page.url()).pathname, "/");
  await input.fill("  " + example + " ");
  await input.press("Enter");
  await isObject(example);
  assert.equal(await results(), initial);
  await page.locator(".dot").first().click();
  const chosen = await results();
  assert.notEqual(chosen, initial);
  await input.fill(second);
  await button("Open").click();
  await isObject(second);
  assert.notEqual(await results(), chosen);
  await page.goBack();
  await isObject(example);
  assert.equal(await results(), chosen);

  // Unknown and malformed IDs leave a way to continue.
  await page.goto(base + "/objects/12");
  await page.getByText("Fink returned no measurements").waitFor();
  const invalid = await page.goto(base + "/objects/abc");
  assert.equal(invalid.status(), 404);
  await page.getByText("isn’t a valid Rubin object ID").waitFor();
  await page.keyboard.press("Tab");
  assert.equal(
    await page.evaluate(() => document.activeElement.textContent),
    "Skip to content",
  );
  await page.goto(base + "/objects/" + example);
  await ready();
  for (const width of [1440, 1024, 768, 720, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 820 });
    await page.waitForTimeout(180);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Object page overflow at " + width,
    );
  }
  assert.deepEqual(errors, []);
  console.log("Browser checks passed.");
} finally {
  await browser.close();
}
