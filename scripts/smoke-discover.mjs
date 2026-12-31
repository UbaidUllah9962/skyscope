// Opt-in live check of the Discover page. Start a production server first.
import assert from "node:assert/strict";
import { launch } from "./browser.mjs";

const base = process.env.BASE_URL || "http://localhost:3000";
const browser = await launch();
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

  // A ranking loads every history once, then stays local.
  await page.goto(base + "/discover?n=10");
  await rows.first().waitFor();
  const all = await ids();
  requests.length = 0;
  // Safari only focuses a button when it is pressed from the keyboard.
  await page.getByRole("button", { name: "Rank by change" }).press("Enter");
  await page.locator(".ranking").waitFor({ timeout: 40000 });
  assert.equal(
    await page.evaluate(() => document.activeElement.textContent.trim()),
    "Stop ranking",
    "focus should stay on the button",
  );
  requests.length = 0;
  const choices = page.locator(".local button[data-band]");
  const compareWith = page.getByLabel("Compare with");
  assert.equal(await compareWith.inputValue(), "night");
  // Rank the same objects from Fink's own rows, not from this app's answer.
  const answer = await fetch(
    "https://api.lsst.fink-portal.org/api/v1/sources",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diaObjectId: all.join(","),
        columns: "r:diaObjectId,r:midpointMjdTai,r:band,r:psfFlux",
        "output-format": "json",
      }),
      signal: AbortSignal.timeout(40000),
    },
  );
  const raw = JSON.parse(await answer.text(), (key, value, context) =>
    key === "r:diaObjectId" ? context.source.replaceAll('"', "") : value,
  );
  function expected(band, gap) {
    return all
      .flatMap((id) => {
        const own = raw
          .filter((r) => r["r:diaObjectId"] === id && r["r:band"] === band)
          .sort((a, b) => a["r:midpointMjdTai"] - b["r:midpointMjdTai"]);
        const last = own.at(-1);
        const first = own.findLast(
          (r) =>
            r["r:midpointMjdTai"] < last["r:midpointMjdTai"] &&
            last["r:midpointMjdTai"] - r["r:midpointMjdTai"] >= gap,
        );
        return first
          ? [{ id, change: last["r:psfFlux"] - first["r:psfFlux"] }]
          : [];
      })
      .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  }
  // The first cell also holds the uncertainty, after a ± sign.
  const topChange = async () =>
    (await rows.first().locator("td").first().innerText()).split("±")[0].trim();
  let compared = 0;
  for (const [option, gap] of [
    ["latest", 0],
    ["night", 0.5],
  ]) {
    await compareWith.selectOption(option);
    for (const choice of await choices.all()) {
      const band = await choice.getAttribute("data-band");
      await choice.click();
      await page.getByText(`Largest changes, ${band} filter`).waitFor();
      const want = expected(band, gap);
      assert.equal(await choice.locator("span").innerText(), "" + want.length);
      if (!want.length) continue;
      assert.deepEqual(
        await ids(),
        want.map((r) => r.id),
        `${band} order, ${option}`,
      );
      const shown = await topChange();
      assert.ok(
        Math.abs(
          Number(shown.replace("−", "-").replace(/[+,]/g, "")) - want[0].change,
        ) < 0.001,
        shown,
      );
      compared += want.length;
    }
  }
  assert.ok(compared > 0, "no pairs to compare");
  assert.deepEqual(requests, [], "ranking choices should stay local");

  // A row opens the same two readings, and Back returns to the ranking.
  await compareWith.selectOption("latest");
  await choices.first().click();
  for (const choice of await choices.all())
    if ((await choice.locator("span").innerText()) !== "0") {
      await choice.click();
      break;
    }
  const ranked = page.url();
  const order = await ids();
  const change = await topChange();
  await rows
    .first()
    .getByRole("link", { name: /light curve/ })
    .click();
  await page.waitForURL("**/objects/" + order[0] + "?band=*");
  await page.locator(".results").waitFor();
  assert.ok((await page.locator(".results").innerText()).includes(change));
  await page.goBack();
  await page.waitForURL(ranked);
  await page.locator(".ranking").waitFor({ timeout: 40000 });
  assert.deepEqual(await ids(), order);
  await page.getByRole("button", { name: "Stop ranking" }).click();
  await page.getByRole("button", { name: "Rank by change" }).waitFor();
  assert.deepEqual(await ids(), all);
  for (const width of [1440, 860, 390, 320]) {
    await page.setViewportSize({ width, height: 820 });
    await page.goto(ranked);
    await page.locator(".ranking").waitFor({ timeout: 40000 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Ranking overflow at " + width,
    );
  }
  await page.setViewportSize({ width: 1366, height: 900 });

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
