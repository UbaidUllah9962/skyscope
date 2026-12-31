// Starts the browser for the live checks. SMOKE_BROWSER can be chromium
// (the default), firefox or webkit. The last two come from
// `npx playwright-core install firefox webkit`.
import playwright from "playwright-core";

export const engine = process.env.SMOKE_BROWSER || "chromium";
if (!["chromium", "firefox", "webkit"].includes(engine))
  throw new Error("SMOKE_BROWSER must be chromium, firefox or webkit.");

export const launch = ({ args } = {}) =>
  engine === "chromium"
    ? playwright.chromium.launch({
        executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
        args,
      })
    : playwright[engine].launch();

// By default Safari on a Mac skips links with Tab and reaches them with
// Option+Tab.
export const tabKey =
  engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
