// Browser tests of the corrected app in real Chrome/Chromium.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { APP, routes, fixClock, waitIdle } from "./support.js";

const VIEWPORTS = { mobile: { width: 375, height: 812 }, tablet: { width: 768, height: 1024 }, desktop: { width: 1280, height: 900 } };

test.describe("layouts", () => {
  for (const [name, size] of Object.entries(VIEWPORTS)) {
    test(`${name} ${size.width}px: no horizontal overflow; status, map and tables usable`, async ({ page }) => {
      const errors = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(e.message));
      await page.setViewportSize(size);
      await routes(page);
      await fixClock(page);
      await page.goto(APP);
      await waitIdle(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      for (const sel of ["#status", "#date-range", "#data-through", "#last-refreshed", "#refresh-button", "#borough-map svg", ".data-table-details summary"]) {
        await expect(page.locator(sel).first(), sel).toBeVisible();
      }
      await expect(page.locator("#borough-map path")).toHaveCount(5);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }
});

test("pinned libraries load under SRI (Chart.js 4.6.3, D3 7.9.2)", async ({ page }) => {
  await routes(page);
  await page.goto(APP);
  await waitIdle(page);
  expect(await page.evaluate(() => [window.Chart?.version, window.d3?.version])).toEqual(["4.6.3", "7.9.2"]);
});

test("SRI blocks a tampered library (integrity is enforced)", async ({ page }) => {
  await page.route("https://cdn.jsdelivr.net/**", (route) =>
    route.fulfill({ status: 200, body: "window.tampered = true;", headers: { "access-control-allow-origin": "*", "content-type": "application/javascript" } })
  );
  await page.route("https://data.cityofnewyork.us/**", (r) => r.abort());
  await page.goto(APP);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.tampered === true)).toBe(false);
});

test.describe("states", () => {
  test("loading: visible spinner state, busy region, disabled controls, no data claim", async ({ page }) => {
    const ctl = await routes(page, "hold");
    await page.goto(APP);
    await expect(page.locator("#status")).toContainText("Loading");
    await expect(page.locator(".status-card")).toHaveAttribute("data-loading", "true");
    await expect(page.locator(".map-card")).toHaveAttribute("aria-busy", "true");
    await expect(page.locator("#apply-filters")).toBeDisabled();
    await expect(page.locator(".insight")).not.toContainText(/Bronx|\d,\d{3}/);
    ctl.release();
    await waitIdle(page);
    await expect(page.locator(".insight")).toContainText("93,289");
  });

  test("HTTP 503: visible error alert, no figures", async ({ page }) => {
    await routes(page, "http503");
    await page.goto(APP);
    await waitIdle(page);
    await expect(page.getByRole("alert")).toContainText("temporarily unavailable (HTTP 503)");
    await expect(page.locator(".insight")).not.toContainText(/\d,\d{3}/);
    await expect(page.locator("#refresh-button")).toBeEnabled();
  });

  test("offline: connection error names the cause", async ({ page }) => {
    await routes(page, "offline");
    await page.goto(APP);
    await waitIdle(page);
    await expect(page.getByRole("alert")).toContainText("Could not reach NYC Open Data");
  });

  test("empty result: accurate message, no stale map", async ({ page }) => {
    await routes(page, "empty");
    await page.goto(APP);
    await waitIdle(page);
    await expect(page.locator("#status")).toContainText("No heat and hot water complaints were found");
    await expect(page.locator("#borough-map svg")).toHaveCount(0);
  });

  test("invalid ZIP: inline error, aria-invalid, focus returned, no request", async ({ page }) => {
    await routes(page);
    await page.goto(APP);
    await waitIdle(page);
    let requests = 0;
    page.on("request", (r) => r.url().includes("erm2-nwe9") && requests++);
    await page.fill("#zip-code", "1045a");
    await page.press("#zip-code", "Enter");
    await expect(page.locator("#zip-error")).toBeVisible();
    await expect(page.locator("#zip-code")).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#zip-code")).toBeFocused();
    expect(requests).toBe(0);
  });

  test("map outline failure: light-coloured fallback text and data table still available", async ({ page }) => {
    await routes(page);
    await page.route("**/gthc-hcne/**", (r) => r.abort());
    await page.goto(APP);
    await waitIdle(page);
    const color = await page.locator(".map-message").evaluate((el) => getComputedStyle(el).color);
    expect(color).toBe("rgb(243, 244, 246)");
    await expect(page.locator("#borough-data-table tbody tr")).toHaveCount(5);
  });
});

test.describe("accessibility", () => {
  for (const view of ["borough map", "ZIP 10463 chart"]) {
    test(`axe (WCAG 2.2 A/AA) finds no violations: ${view}`, async ({ page }) => {
      await routes(page);
      await page.goto(APP);
      await waitIdle(page);
      if (view.startsWith("ZIP")) {
        await page.fill("#zip-code", "10463");
        await page.press("#zip-code", "Enter");
        await waitIdle(page);
      }
      await page.locator("details").evaluateAll((els) => els.forEach((d) => (d.open = true)));
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} node(s) — ${v.help}`);
      expect(summary, summary.join("\n")).toEqual([]);
    });
  }

  test("keyboard: Tab reaches every control in order and Enter applies filters", async ({ page }) => {
    await routes(page);
    await page.goto(APP);
    await waitIdle(page);
    const order = [];
    for (let i = 0; i < 9; i += 1) {
      await page.keyboard.press("Tab");
      order.push(await page.evaluate(() => {
        const a = document.activeElement;
        return a.id || a.tagName.toLowerCase() + ":" + a.textContent.trim().slice(0, 30);
      }));
    }
    expect(order.slice(0, 7)).toEqual([
      "borough-select",
      "zip-code",
      "complaint-filter",
      "apply-filters",
      "refresh-button",
      "summary:View borough totals as a table",
      "a:Request a Custom Analysis"
    ]);
    await page.focus("#zip-code");
    await page.keyboard.type("10458");
    await page.keyboard.press("Enter");
    await waitIdle(page);
    await expect(page.locator(".insight")).toContainText("ZIP code 10458 recorded 8,014");
    await page.keyboard.press("Shift+Tab");
  });

  test("keyboard: focus indicator is rendered on each control", async ({ page }) => {
    await routes(page);
    await page.goto(APP);
    await waitIdle(page);
    const results = [];
    for (const sel of ["#borough-select", "#zip-code", "#complaint-filter", "#apply-filters", "#refresh-button", ".data-table-details summary"]) {
      await page.focus(sel);
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      results.push(await page.evaluate(() => {
        const s = getComputedStyle(document.activeElement);
        return `${document.activeElement.id || document.activeElement.tagName}:${s.outlineStyle}:${s.outlineWidth}`;
      }));
    }
    expect(results.every((r) => !/:none:/.test(r)), results.join(", ")).toBe(true);
  });
});
