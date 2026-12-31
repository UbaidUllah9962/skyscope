// Opt-in browser test of the telescope images. Like smoke.mjs, it uses real
// Fink data and needs a running production server.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const base = process.env.BASE_URL || "http://localhost:3000";
const object = "/objects/313761043604045880";
// Two r-band alerts whose images have different sizes.
const a = "313761043604045880",
  b = "170063687211548713";
const pair = `${object}?band=r&a=${a}&b=${b}`;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
});

async function open(path, prepare) {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 900 },
  });
  page.setDefaultTimeout(30000);
  const errors = [],
    asked = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.url().includes("/api/cutouts/")) asked.push(r.url());
  });
  await prepare?.(page);
  await page.goto(base + path);
  return { page, errors, asked };
}
const panel = (page, n) => page.locator(".cutout").nth(n);
const picture = (page, n) => panel(page, n).locator("img");
const loaded = (page, count) =>
  page.waitForFunction(
    (count) => {
      const images = [...document.querySelectorAll(".cutout img")];
      return (
        images.length === count &&
        images.every((i) => i.complete && i.naturalWidth > 0)
      );
    },
    count,
    { timeout: 30000 },
  );

const checks = {
  async "two dates, then one alert"() {
    const { page, errors, asked } = await open(pair);
    await page.getByRole("button", { name: "Inspect images" }).click();
    await loaded(page, 2);
    assert(page.url().includes("view=images") && page.url().includes("a=" + a));
    assert.deepEqual(
      asked.map((url) => url.match(/cutouts\/(\d+)\?kind=(\w+)/).slice(1)),
      [
        [a, "Science"],
        [b, "Science"],
      ],
      "only the visible images are requested",
    );
    assert((await panel(page, 0).innerText()).includes(a));
    assert((await panel(page, 1).innerText()).includes(b));
    await page.getByText("Alignment unverified").waitFor();
    // Every pixel covers the same angle, so both must be drawn at one scale.
    await page.waitForFunction(() => {
      const [x, y] = [...document.querySelectorAll(".cutout img")].map(
        (i) => i.getBoundingClientRect().width / i.naturalWidth,
      );
      return Math.abs(x / y - 1) < 0.02;
    });
    const [first, second] = await page
      .locator(".cutout img")
      .evaluateAll((all) => all.map((i) => i.naturalWidth));
    assert.notEqual(first, second, "the example should compare two sizes");

    await panel(page, 0)
      .getByRole("button", { name: /^Zoom in/ })
      .click();
    await panel(page, 0).getByText("2×").waitFor();
    await panel(page, 1).getByText("1×").waitFor();
    await panel(page, 0).getByText("Reset zoom").click();

    await page.getByRole("button", { name: "Difference", exact: true }).click();
    await loaded(page, 2);
    await page.getByText("Neither one is B minus A").waitFor();
    await page.getByRole("button", { name: "Inspect one alert" }).click();
    await loaded(page, 3);
    assert.deepEqual(await page.locator(".cutout h3").allInnerTexts(), [
      "Science",
      "Template",
      "Difference",
    ]);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      panel(page, 1).getByText("Original FITS").click(),
    ]);
    assert.equal(download.suggestedFilename(), b + "_Template.fits");

    await page.getByRole("button", { name: "Close images" }).click();
    await page.locator(".images").waitFor({ state: "detached" });
    assert(!page.url().includes("view=") && page.url().includes("b=" + b));
    await page.waitForFunction(() =>
      document.activeElement?.matches('[data-view="images"]'),
    );
    assert.deepEqual(errors, []);
  },
  async "one failed image leaves the other"() {
    let broken = true;
    const { page } = await open(pair + "&view=images", (p) =>
      p.route(new RegExp("/api/cutouts/" + b), (route) =>
        broken
          ? route.fulfill({
              status: 503,
              json: { error: "unavailable", retryAt: Date.now() + 1500 },
            })
          : route.continue(),
      ),
    );
    await panel(page, 1).getByText("We couldn’t load this image").waitFor();
    await loaded(page, 1);
    assert(await picture(page, 0).isVisible());
    const retry = panel(page, 1).getByRole("button", { name: "Retry" });
    assert(await retry.isDisabled(), "retry waits until the server is ready");
    broken = false;
    await retry.click();
    await loaded(page, 2);
  },
  async "an absent image is explained"() {
    const { page } = await open(pair + "&view=images", (p) =>
      p.route(/\/api\/cutouts\//, (route) =>
        route.fulfill({ status: 404, json: { error: "missing" } }),
      ),
    );
    await panel(page, 0).getByText("Fink has no image of this kind").waitFor();
    assert(await page.locator(".plot").first().isVisible());
  },
  async "a slow image never gets a new caption"() {
    const { page } = await open(pair + "&view=images", (p) =>
      p.route(/\/api\/cutouts\//, async (route) => {
        const late = [a, b].some((id) => route.request().url().includes(id));
        if (late) await new Promise((done) => setTimeout(done, 2500));
        await route.continue().catch(() => {});
      }),
    );
    await page.getByText("Loading image…").first().waitFor();
    await page.locator('.filters button[data-band="i"]').click();
    await loaded(page, 2);
    await page.waitForTimeout(3000);
    const shown = await page.locator(".cutout").evaluateAll((all) =>
      all.map((f) => ({
        alt: f.querySelector("img").alt,
        text: f.querySelector("dl").innerText,
      })),
    );
    for (const { alt, text } of shown) {
      assert.match(alt, /, i filter,/);
      assert(!text.includes(a) && !text.includes(b));
    }
    assert(page.url().includes("view=images"));
  },
  async "the server refuses unknown options"() {
    const get = async (path) =>
      (await fetch(base + "/api/cutouts" + path)).status;
    assert.deepEqual(
      await Promise.all([get("/x"), get(`/${a}?kind=All`), get("/12")]),
      [400, 400, 404],
    );
  },
  async "no sideways scrolling"() {
    const { page } = await open(pair + "&view=images");
    await loaded(page, 2);
    for (const width of [1440, 1024, 768, 390, 360, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(150);
      const extra = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      assert(extra <= 0, `${extra}px too wide at ${width}px`);
    }
  },
};

// Independent pages, a few at a time to stay polite to Fink.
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
console.log("Image checks passed.");
