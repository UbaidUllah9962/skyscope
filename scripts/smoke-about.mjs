// Opt-in browser test of the About page. It needs a running production server.
// The links it follows open pages that use real Fink data.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const base = process.env.BASE_URL || "http://localhost:3000";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
});

async function open(path, viewport = { width: 1366, height: 900 }) {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const response = await page.goto(base + path);
  assert.equal(response.status(), 200, `${path} answered ${response.status()}`);
  return { page, errors };
}

const checks = {
  "the navigation leads to it and marks it": async () => {
    const { page, errors } = await open("/map");
    await page.getByRole("link", { name: "About", exact: true }).click();
    await page.waitForURL(base + "/about");
    const link = page.getByRole("link", { name: "About", exact: true });
    assert.equal(await link.getAttribute("aria-current"), "page");
    await page.waitForFunction(() => document.title === "About · SkyScope");
    assert.deepEqual(errors, []);
  },
  "every section is reachable from the list at the top": async () => {
    const { page } = await open("/about");
    assert.equal(await page.locator("h1").count(), 1);
    const links = page
      .getByRole("navigation", { name: "On this page" })
      .getByRole("link");
    const targets = await links.evaluateAll((all) =>
      all.map((a) => a.getAttribute("href")),
    );
    assert.deepEqual(targets, [
      "#data",
      "#terms",
      "#coverage",
      "#methods",
      "#credits",
    ]);
    for (const target of targets)
      assert.equal(await page.locator(`h2${target}`).count(), 1, target);
    assert.equal(await page.locator("main h2").count(), targets.length);
  },
  "it loads nothing from other sites": async () => {
    const page = await browser.newPage();
    const outside = [];
    page.on("request", (request) => {
      if (!request.url().startsWith(base) && !request.url().startsWith("data:"))
        outside.push(request.url());
    });
    const response = await page.goto(base + "/about", {
      waitUntil: "networkidle",
    });
    assert.equal(response.status(), 200);
    assert.deepEqual(outside, []);
  },
  "its own links work": async () => {
    const { page } = await open("/about");
    const paths = await page
      .locator('main a[href^="/"]')
      .evaluateAll((all) => [
        ...new Set(all.map((a) => a.getAttribute("href"))),
      ]);
    assert(paths.length >= 3, "expected links to the other pages");
    for (const path of paths) {
      const response = await page.request.get(base + path);
      assert.equal(response.status(), 200, path);
    }
  },
  "other pages lead to the explanations": async () => {
    const { page } = await open("/objects/313761043604045880");
    await page
      .locator("footer")
      .getByRole("link", { name: "About the data" })
      .click();
    await page.waitForURL(base + "/about");
  },
  "it fits every width": async () => {
    const { page } = await open("/about");
    for (const width of [1440, 1024, 768, 390, 360, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const extra = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      assert(extra <= 0, `${extra}px too wide at ${width}px`);
    }
    for (const link of await page.locator(".site-nav .nav-link").all()) {
      const box = await link.boundingBox();
      assert(box.height >= 44, "navigation links need 44 px to tap");
    }
  },
};

const queue = Object.entries(checks);
let failed = false;
async function worker() {
  for (let next; (next = queue.shift());) {
    try {
      await next[1]();
      console.log("ok   " + next[0]);
    } catch (error) {
      failed = true;
      console.error("FAIL " + next[0] + "\n" + error.message);
    }
  }
}
try {
  await Promise.all([worker(), worker(), worker()]);
} finally {
  await browser.close();
}
if (failed) process.exit(1);
console.log("About checks passed.");
