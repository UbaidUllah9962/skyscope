// Opt-in integration smoke test. Start a production server locally first.
// This is separate from the offline unit tests because it uses real Fink data.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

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
  await page.goto("http://localhost:3000/", {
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
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  console.log("Browser checks passed.");
} finally {
  await browser.close();
}
