// Opt-in browser test of the analysis. Like smoke.mjs, it uses real Fink data
// and needs a running production server.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const base = process.env.BASE_URL || "http://localhost:3000";
const object = "/objects/313761043604045880";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
});

async function open(path, viewport = { width: 1366, height: 900 }) {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + path);
  await page.getByText("Measurements", { exact: false }).first().waitFor();
  return { page, errors };
}
const stat = (page, name) =>
  page
    .locator(".stat")
    .filter({ has: page.getByText(name, { exact: true }) })
    .locator("dd");
const number = (text) =>
  Number(
    text
      .replaceAll(",", "")
      .replace("−", "-")
      .match(/-?[\d.]+/)[0],
  );
async function download(page, name) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name }).click(),
  ]);
  return {
    name: file.suggestedFilename(),
    text: await readFile(await file.path(), "utf8"),
  };
}
function readCsv(text) {
  const [head, ...lines] = text.trimEnd().split("\r\n");
  const names = head.split(",");
  return lines.map((line) =>
    Object.fromEntries(line.split(",").map((v, i) => [names[i], v])),
  );
}
const median = (values) => {
  const v = values.toSorted((x, y) => x - y),
    m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

const checks = {
  async "statistics match the downloaded rows"() {
    const { page, errors } = await open(object + "?band=i");
    const asked = [];
    await page.getByRole("button", { name: "Analyze" }).click();
    await page.locator(".lanes svg").waitFor();
    page.on("request", (r) => {
      const url = r.url();
      if (url.startsWith("http") && !url.includes("/icon.svg")) asked.push(url);
    });
    await page.getByLabel("From day").fill("50");
    await page.getByLabel("To day").fill("150.5");
    await page.getByRole("button", { name: "Apply days" }).click();
    await page.getByRole("heading", { name: /^Chosen days, i/ }).waitFor();
    await page.getByText(/outside the chosen days/).waitFor();

    const csv = await download(page, "Selected rows (CSV)");
    assert.equal(csv.name, "skyscope_313761043604045880_i_selected.csv");
    const rows = readCsv(csv.text);
    assert(rows.length > 10);
    for (const row of rows) {
      assert.equal(row.band, "i");
      assert(Number(row.day) >= 50 && Number(row.day) <= 150.5);
      assert.match(row.source_id, /^\d{15,19}$/);
    }
    const values = rows.map((r) => Number(r.psf_flux_njy));
    const weights = rows.map((r) => 1 / Number(r.psf_flux_err_njy) ** 2);
    const mean =
      values.reduce((sum, v, i) => sum + v * weights[i], 0) /
      weights.reduce((sum, w) => sum + w);
    const center = median(values);
    const near = async (name, expected) =>
      assert(
        Math.abs(number(await stat(page, name).innerText()) - expected) < 6e-4,
        `${name} should be ${expected}`,
      );
    await near("Readings", rows.length);
    await near("Median", center);
    await near("Lowest and highest", Math.min(...values));
    await near("Range", Math.max(...values) - Math.min(...values));
    await near(
      "Median absolute deviation",
      median(values.map((v) => Math.abs(v - center))),
    );
    await near("Weighted mean", mean);
    await page.getByText(`Showing ${rows.length} of`).waitFor();

    const every = readCsv(
      (await download(page, "All returned rows (CSV)")).text,
    );
    assert(new Set(every.map((r) => r.band)).size > 1);
    assert.equal(
      every.filter((r) => r.selection.includes("selected")).length,
      rows.length,
    );
    assert.deepEqual(
      every
        .map((r) => r.selection.replace("selected", "").replace(";", ""))
        .filter(Boolean),
      ["A", "B"],
    );
    const json = JSON.parse(
      (await download(page, "Analysis with settings (JSON)")).text,
    );
    assert.equal(json.summary.count, rows.length);
    assert.equal(json.rows.length, every.length);
    assert.equal(json.object_id, "313761043604045880");
    assert.deepEqual(asked, [], "the analysis works on loaded data");
    assert.deepEqual(errors, []);
  },
  async "the worked example"() {
    const { page } = await open(
      object +
        "?band=i&a=171396311551049868&b=171413872243638287&view=analysis",
    );
    const text = (name) => stat(page, name).innerText();
    assert.match(await text("Elapsed time"), /3\.898941 days/);
    assert.match(await text("Change"), /−608\.333 nJy/);
    assert.match(await text("Average rate"), /−156\.025 nJy per day/);
    assert.match(
      await text("Estimated uncertainty of the change"),
      /±408\.314 nJy/,
    );
    assert.match(await text("Standardized change"), /−1\.49/);
  },
  async "dragging, sharing and clearing days"() {
    const { page } = await open(object + "?band=r&view=analysis");
    const chart = page.locator(".lanes svg");
    await chart.scrollIntoViewIfNeeded();
    const box = await chart.boundingBox();
    await page.mouse.move(box.x + box.width * 0.3, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + 90, { steps: 5 });
    await page.mouse.up();
    await page.getByRole("heading", { name: /^Chosen days/ }).waitFor();
    assert(page.url().includes("from=") && page.url().includes("to="));
    const count = await stat(page, "Readings").innerText();
    await page.locator('.filters button[data-band="g"]').click();
    await page
      .getByRole("heading", { name: "Chosen days, g filter" })
      .waitFor();
    assert(page.url().includes("from="), "days stay when the filter changes");
    await page.locator('.filters button[data-band="r"]').click();
    await page.reload();
    assert.equal(await stat(page, "Readings").innerText(), count);
    await page.getByRole("button", { name: "Show all days" }).click();
    await page.getByRole("heading", { name: /^All days/ }).waitFor();
    await page.getByLabel("From day").fill("9");
    await page.getByLabel("To day").fill("3");
    await page.getByLabel("To day").press("Enter");
    await page.getByText("Enter days as numbers").waitFor();
    // An empty stretch must not break the table or the statistics.
    await page.getByLabel("From day").fill("150");
    await page.getByLabel("To day").fill("151");
    await page.getByLabel("To day").press("Enter");
    await page.getByText("No readings are left").waitFor();
    assert(
      await page
        .getByRole("button", { name: "Selected rows (CSV)" })
        .isDisabled(),
    );
    await page.getByRole("button", { name: "Close analysis" }).click();
    assert(!page.url().includes("from="));
    await page.waitForFunction(() =>
      document.activeElement?.matches('[data-view="analysis"]'),
    );
  },
  async "flagging unusual readings can be undone"() {
    const { page } = await open(object + "?band=r&view=analysis");
    const before = number(await stat(page, "Readings").innerText());
    await page.getByLabel(/Flag readings/).selectOption("3");
    const status = await page.getByText(/flagged out of/).innerText();
    const flagged = number(status);
    await page.getByLabel(/Leave flagged/).check();
    assert.equal(
      number(await stat(page, "Readings").innerText()),
      before - flagged,
    );
    await page.getByLabel(/Leave flagged/).uncheck();
    assert.equal(number(await stat(page, "Readings").innerText()), before);
  },
  async "no sideways scrolling"() {
    const { page } = await open(object + "?view=analysis");
    await page.locator(".lanes svg").waitFor();
    for (const width of [1440, 1024, 768, 390, 360, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(200);
      const extra = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      assert(extra <= 0, `${extra}px too wide at ${width}px`);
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
console.log("Analysis checks passed.");
