// Opt-in browser test of basic accessibility on every page. Like smoke.mjs,
// it uses real Fink data and needs a running production server. It doesn't
// replace trying the site with a screen reader.
import assert from "node:assert/strict";
import { engine, launch, tabKey } from "./browser.mjs";

const base = process.env.BASE_URL || "http://localhost:3000";
const object = "/objects/313761043604045880";
const pages = {
  "/": ".dot",
  [object + "?forced=1"]: "#forced",
  [object + "?view=images"]: ".cutout",
  [object + "?view=analysis"]: ".lanes svg",
  "/discover?n=10": "tbody tr",
  "/discover?n=10&rank=i": ".ranking tbody tr",
  "/map?ra=8.986275&dec=-42.709834&radiusArcsec=60": "tbody tr",
  "/about": "h2",
  "/objects/12": ".notice",
  "/objects/abc": ".notice",
  "/no-such-page": ".notice",
};
const browser = await launch();

async function open(path, options) {
  const context = await browser.newContext(options);
  context.setDefaultTimeout(30000);
  const page = await context.newPage();
  const response = await page.goto(base + path);
  await page.locator(pages[path]).first().waitFor();
  return { page, response, close: () => context.close() };
}

async function structure(page, path) {
  assert.equal(await page.getByRole("main").count(), 1, "one main region");
  assert.equal(
    await page.getByRole("heading", { level: 1 }).count(),
    1,
    "one page heading",
  );
  const problems = await page.evaluate(() => {
    const text = (e) => e.textContent.replace(/\s+/g, " ").trim();
    const found = [];
    const names = [...document.querySelectorAll("section, [role=region]")]
      .map(
        (e) =>
          e.getAttribute("aria-label") ||
          e
            .getAttribute("aria-labelledby")
            ?.split(" ")
            .map((id) => text(document.getElementById(id)))
            .join(" "),
      )
      .filter(Boolean);
    for (const name of new Set(names))
      if (names.filter((n) => n === name).length > 1)
        found.push(`two regions are called "${name}"`);
    // Voice control users say the words they can see.
    for (const e of document.querySelectorAll(
      "button[aria-label], a[aria-label]",
    ))
      if (
        /\w/.test(e.innerText) &&
        !e
          .getAttribute("aria-label")
          .toLowerCase()
          .includes(e.innerText.replace(/\s+/g, " ").trim().toLowerCase())
      )
        found.push(`"${e.innerText}" is called "${e.ariaLabel}"`);
    return found;
  });
  assert.deepEqual(problems, [], path);
}

async function keyboard(page) {
  await page.evaluate(() => scrollTo(0, 0));
  await page.keyboard.press(tabKey);
  assert.equal(
    await page.evaluate(() => document.activeElement.textContent),
    "Skip to content",
  );
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press(tabKey);
    // WebKit scrolls to a text field shortly after focusing it.
    await page
      .waitForFunction(
        () => {
          const e = document.activeElement;
          const box = e.getBoundingClientRect();
          return (
            e === document.body ||
            (box.width > 0 && box.bottom > 0 && box.top < window.innerHeight)
          );
        },
        null,
        { timeout: 3000 },
      )
      .catch(async () => {
        const lost = await page.evaluate(() =>
          document.activeElement.outerHTML.slice(0, 120),
        );
        assert.fail("focus moved out of sight: " + lost);
      });
  }
}

async function touch(page) {
  const small = await page.evaluate(() =>
    [...document.querySelectorAll("button, select, summary, a[href]")]
      .filter((e) => {
        const box = e.getBoundingClientRect();
        // Links inside sentences are exempt, and so is the map's own logo.
        return (
          box.width > 1 &&
          !e.closest("p, dd, li, .skip, .sky-canvas") &&
          (box.width < 43.5 || box.height < 43.5)
        );
      })
      .map((e) => {
        const { width, height } = e.getBoundingClientRect();
        const name = e.ariaLabel || e.textContent.trim();
        return `${name} ${Math.round(width)}×${Math.round(height)}`;
      }),
  );
  assert.deepEqual([...new Set(small)], [], "too small to tap");
}

const jobs = Object.keys(pages).flatMap((path) => [
  [
    path + " reads well",
    async () => {
      const { page, response, close } = await open(path);
      if (/abc|no-such/.test(path)) assert.equal(response.status(), 404);
      await structure(page, path);
      await keyboard(page);
      await close();
    },
  ],
  [
    path + " works by touch and at 200% zoom",
    async () => {
      const phone = await open(path, {
        viewport: { width: 360, height: 740 },
        hasTouch: true,
        ...(engine !== "firefox" && { isMobile: true }),
      });
      if (
        await phone.page.evaluate(() => matchMedia("(pointer: coarse)").matches)
      )
        await touch(phone.page);
      await phone.close();
      // Zooming a 1366 px window to 200% leaves 683 px for the layout.
      const zoomed = await open(path, {
        viewport: { width: 683, height: 400 },
        reducedMotion: "reduce",
      });
      assert(
        await zoomed.page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        "sideways scrolling at 200% zoom",
      );
      await zoomed.close();
    },
  ],
]);
let failed = false;
async function worker() {
  for (let next; (next = jobs.shift());) {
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
console.log("Accessibility checks passed.");
