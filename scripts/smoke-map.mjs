// Opt-in browser test of the sky map. Like smoke.mjs, it uses real Fink data
// and needs a running production server.
import assert from "node:assert/strict";
import { launch } from "./browser.mjs";

const base = process.env.BASE_URL || "http://localhost:3000";
const region = "/map?ra=8.986275&dec=-42.709834&radiusArcsec=60";
const example = "313761043604045880";
const browser = await launch({
  args: process.platform === "darwin" ? ["--use-angle=metal"] : [],
});

async function open(path, options = {}, prepare) {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 900 },
    ...options,
  });
  page.setDefaultTimeout(30000);
  const errors = [],
    hosts = new Set();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    const { protocol, host } = new URL(r.url());
    if (protocol.startsWith("http")) hosts.add(host);
  });
  await prepare?.(page);
  await page.goto(base + path);
  return { page, errors, hosts };
}
const ready = (page) =>
  page
    .locator(".sky-caption")
    .getByText(/^Center RA/)
    .waitFor();
const viewText = (page) => page.locator(".sky-caption p").first().innerText();
const rows = (page) => page.locator(".found tbody tr");

const checks = {
  async "region search, markers and list"() {
    const { page, errors, hosts } = await open(region);
    await ready(page);
    await rows(page).first().waitFor();
    // The whole circle must fit, so the view is wider than its 2′ diameter.
    const wide = Number((await viewText(page)).match(/View ([\d.]+)′/)[1]);
    assert(wide > 2.6 && wide < 8, "view width " + wide);
    // Aladin keeps the zoom it was given instead of rescaling it later.
    await page.getByRole("button", { name: "Recenter" }).click();
    assert.match(await viewText(page), new RegExp(`View ${wide.toFixed(1)}′`));

    // The nearest object sits at the center, so a click there selects it.
    const requests = [];
    // The browser re-reads the tab icon when the address changes.
    page.on("request", (r) => {
      const url = r.url();
      if (url.startsWith(base) && !url.includes("/icon.svg"))
        requests.push(url);
    });
    const box = await page.locator(".sky-host").boundingBox();
    await page.waitForTimeout(500);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const nearest = await rows(page).first().locator("th").innerText();
    await page.locator(".sky-side h3", { hasText: nearest }).waitFor();
    assert(page.url().includes("object=" + nearest));
    assert.equal(await rows(page).first().getAttribute("aria-current"), "true");

    // The same details open from the list, and nothing above asks the server.
    const second = await rows(page).nth(1).locator("th").innerText();
    await rows(page).nth(1).getByRole("button").click();
    await page.locator(".sky-side h3", { hasText: second }).waitFor();
    const before = await viewText(page);
    await page.locator(".sky-host").focus();
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(
      (old) => document.querySelector(".sky-caption p").innerText !== old,
      before,
    );
    await page.getByLabel("Show markers").uncheck();
    await page.locator(".sky-tools select").selectOption("color");
    await page.getByText(/Background: DSS2 Color/).waitFor();
    assert.deepEqual(requests, [], "local actions contacted the server");

    // Opening an object and going back restores the selection.
    await page.locator(".sky-side").getByText("Open explorer").click();
    await page.waitForURL("**/objects/" + second);
    await page.getByText("Locate on map").waitFor();
    await page.goBack();
    await page.locator(".sky-side h3", { hasText: second }).waitFor();
    await ready(page);
    assert.equal(await page.locator(".sky-canvas").count(), 1);
    await page.getByRole("button", { name: "Search this area" }).click();
    await page.waitForURL(
      (url) => !url.searchParams.has("object") && url.pathname === "/map",
    );
    await page.getByText(/objects? with alerts within|No objects/).waitFor();

    const outside = [...hosts].filter((h) => h !== new URL(base).host);
    assert(
      outside.every((h) => /^alasky(bis)?\.(cds\.)?unistra\.fr$/.test(h)),
      "unexpected hosts " + outside,
    );
    assert.deepEqual(errors, []);
  },
  async "locating an object"() {
    const { page } = await open("/objects/" + example);
    await page.getByRole("link", { name: "Locate on map" }).click();
    await page.locator(".sky-side h3", { hasText: example }).waitFor();
    await page.getByText("Centered on object " + example).waitFor();
    await ready(page);
  },
  async "Discover results on the map"() {
    const { page } = await open("/discover?n=10");
    const link = page.getByRole("link", { name: /^Locate on map/ }).first();
    const id = (await link.getAttribute("href")).match(/object=(\d+)/)[1];
    await link.click();
    await page.locator(".sky-side h3", { hasText: id }).waitFor();
    await page.getByText("Objects from Discover").waitFor();
    await ready(page);
  },
  async "empty sky and bad input"() {
    const { page } = await open("/map?ra=100&dec=80&radiusArcsec=5");
    await page.getByText("No objects with alerts were returned").waitFor();
    await ready(page);
    await page.getByLabel(/Declination/).fill("95");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.getByText("Enter a declination").waitFor();
    assert.equal(await page.getByLabel(/Declination/).inputValue(), "95");
  },
  async "a second search before the first finishes"() {
    const { page } = await open("/map");
    await ready(page);
    const search = async (dec) => {
      await page.getByLabel(/Right ascension/).fill("8.986275");
      await page.getByLabel(/Declination/).fill(dec);
      await page.getByLabel(/Declination/).press("Enter");
    };
    await search("-42.7");
    await search("-42.709834");
    await page.waitForURL("**dec=-42.709834**");
    await rows(page).first().waitFor();
    await page.waitForTimeout(3000);
    assert(page.url().includes("dec=-42.709834"));
    assert.match(await viewText(page), /Dec −42\.70983/);
  },
  async "typing during a search is kept when it finishes"() {
    const { page } = await open("/map", {}, (p) =>
      p.route(/\/map\?.*dec=-42\.7&/, async (route) => {
        await new Promise((done) => setTimeout(done, 1500));
        await route.continue();
      }),
    );
    await ready(page);
    const dec = page.getByLabel(/Declination/);
    await page.getByLabel(/Right ascension/).fill("8.986275");
    await dec.fill("-42.7");
    await dec.press("Enter");
    await dec.fill("-42.709834");
    await page.waitForURL("**dec=-42.7&**");
    await rows(page).first().waitFor();
    assert.equal(await dec.inputValue(), "-42.709834");
    await dec.press("Enter");
    await page.waitForURL("**dec=-42.709834**");
    // Without new typing, the fields follow the page.
    await page.goBack();
    await page.waitForURL("**dec=-42.7&**");
    await page.waitForFunction(
      () => document.querySelector("input[name=dec]").value === "-42.7",
    );
  },
  async "drawing stops after leaving the map"() {
    const { page } = await open("/map", {}, (p) =>
      p.addInitScript(() => {
        window.frames_ = 0;
        const original = window.requestAnimationFrame;
        window.requestAnimationFrame = (callback) => {
          window.frames_++;
          return original.call(window, callback);
        };
      }),
    );
    const frames = () =>
      page.evaluate(async () => {
        const before = window.frames_;
        await new Promise((done) => setTimeout(done, 1000));
        return window.frames_ - before;
      });
    await ready(page);
    assert((await frames()) > 10, "the open map should be drawing");
    await page.getByRole("link", { name: "Discover", exact: true }).click();
    await page.locator(".found tbody tr").first().waitFor();
    await page.waitForTimeout(500);
    assert((await frames()) < 5, "the closed map is still drawing");
    await page.goBack();
    await ready(page);
    assert((await frames()) > 10, "the reopened map should draw again");
  },
  async "failed background tiles"() {
    const { page } = await open(region, {}, (p) =>
      p.route(/unistra\.fr/, (route) => route.abort()),
    );
    await page.getByText("background image couldn’t be loaded").waitFor();
    await rows(page).first().getByRole("button").click();
    await page.locator(".sky-side h3").waitFor();
  },
  async "no WebGL"() {
    const { page, errors } = await open(region, {}, (p) =>
      p.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
          return type.startsWith("webgl")
            ? null
            : original.call(this, type, ...rest);
        };
      }),
    );
    await page.getByText("The map can’t be shown").waitFor();
    await rows(page).first().getByRole("button").click();
    await page.locator(".sky-side h3").waitFor();
    assert.deepEqual(errors, []);
  },
  async "no sideways scrolling"() {
    const { page } = await open(region);
    await rows(page).first().waitFor();
    await ready(page);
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
console.log("Map checks passed.");
