// Browser tests of the corrected app in real Chrome/Chromium.
import { test, expect } from "@playwright/test";
import { readFileSync, mkdirSync } from "node:fs";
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
    await page.route(/gthc-hcne|borough-boundaries\.geojson/, (r) => r.abort());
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
    for (let i = 0; i < 11; i += 1) {
      await page.keyboard.press("Tab");
      order.push(await page.evaluate(() => {
        const a = document.activeElement;
        return a.id || a.tagName.toLowerCase() + ":" + a.textContent.trim().slice(0, 30);
      }));
    }
    expect(order.slice(0, 9)).toEqual([
      "borough-select",
      "zip-code",
      "complaint-filter",
      "apply-filters",
      "refresh-button",
      "download-csv",
      "copy-link",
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

// ---- Release corrections C, D and P3-3, and the extra automated checks -------------

const CONTROLS = ["#borough-select", "#zip-code", "#complaint-filter", "#apply-filters", "#refresh-button", "#download-csv", "#copy-link"];

test("C: at 375px every control is at least 44px tall, labels sit above controls, inputs use 16px text", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await routes(page);
  await page.goto(APP);
  await waitIdle(page);
  for (const sel of [...CONTROLS, ".data-table-details summary"]) {
    const box = await page.locator(sel).first().boundingBox();
    expect(box.height, `${sel} height`).toBeGreaterThanOrEqual(44);
  }
  const fontSize = await page.locator("#zip-code").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(fontSize).toBeGreaterThanOrEqual(16);
  const label = await page.locator('label[for="zip-code"]').boundingBox();
  const input = await page.locator("#zip-code").boundingBox();
  expect(label.y + label.height).toBeLessThanOrEqual(input.y + 1);
});

test("C: desktop filter layout is unchanged (controls stay on one line at 1280px)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await routes(page);
  await page.goto(APP);
  await waitIdle(page);
  const ys = await Promise.all(["#borough-select", "#zip-code", "#complaint-filter"].map((s) => page.locator(s).boundingBox().then((b) => Math.round(b.y))));
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(4);
});

test("D: keyboard focus shows a 3px outline on every control (screenshots saved)", async ({ page, browserName }) => {
  await routes(page);
  await page.goto(APP);
  await waitIdle(page);
  mkdirSync("test-results/focus", { recursive: true });
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  const seen = {};
  for (let i = 0; i < 12 && Object.keys(seen).length < CONTROLS.length; i += 1) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const a = document.activeElement;
      const s = getComputedStyle(a);
      return { id: a.id, style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
    });
    if (CONTROLS.includes(`#${info.id}`) && !seen[info.id]) {
      seen[info.id] = info;
      await page.locator(`#${info.id}`).screenshot({ path: `test-results/focus/${browserName}-${info.id}.png`, animations: "disabled" }).catch(() => {});
    }
  }
  for (const sel of CONTROLS) {
    const info = seen[sel.slice(1)];
    expect(info, `${sel} reached by Tab`).toBeTruthy();
    expect(info.style, `${sel} outline style`).not.toBe("none");
    expect(info.width, `${sel} outline width`).toBeGreaterThanOrEqual(3);
  }
});

test("Reflow: no horizontal scrolling at 320px wide (WCAG 1.4.10)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await routes(page);
  await page.goto(APP);
  await waitIdle(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("Zoom: at 200% (640px CSS viewport) content fits and controls stay usable (WCAG 1.4.4)", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 450 });
  await routes(page);
  await page.goto(APP);
  await waitIdle(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  for (const sel of CONTROLS) await expect(page.locator(sel)).toBeVisible();
});

test("Reduced motion: the loading spinner does not animate", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const ctl = await routes(page, "hold");
  await page.goto(APP);
  await expect(page.locator(".status-card")).toHaveAttribute("data-loading", "true");
  const anim = await page.locator("#status").evaluate((el) => getComputedStyle(el, "::before").animationName);
  expect(anim).toBe("none");
  ctl.release();
});

test("Forced colours (Windows high contrast): content, controls and focus remain visible", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "WebKit does not support forced-colors emulation");
  await page.emulateMedia({ forcedColors: "active" });
  await routes(page);
  await page.goto(APP);
  await waitIdle(page);
  await expect(page.locator(".insight")).toContainText("93,289");
  for (const sel of CONTROLS) await expect(page.locator(sel)).toBeVisible();
  await page.focus("#apply-filters");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  const outline = await page.locator("#apply-filters").evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
});

test("P3-3: a shared link opens with its filters, and Download CSV saves the figures shown", async ({ page }) => {
  await routes(page);
  await page.goto(`${APP}?zip=10463`);
  await waitIdle(page);
  await expect(page.locator(".insight")).toContainText("ZIP code 10463 recorded 4,044");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#download-csv")]);
  expect(download.suggestedFilename()).toBe("nyc311-heat-hot-water_zip-10463_all_2026-12-12.csv".replace("2026-12-12", await page.evaluate(() => {
    const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  })));
  const csv = readFileSync(await download.path(), "utf8");
  expect(csv).toMatch(/^view,category,complaints,/);
  expect(csv).toMatch(/\r\nZIP total,ZIP 10463,4044,/);
  await page.fill("#zip-code", "");
  await page.selectOption("#borough-select", "QUEENS");
  await page.click("#apply-filters");
  await waitIdle(page);
  expect(new URL(page.url()).search).toBe("?borough=QUEENS");
});

// ---- Map reliability (incident 2026-12-15) --------------------------------------------

test("Map stall: everything else works; after the timeout a fallback and Retry map appear; Retry draws the map", async ({ page }) => {
  await page.addInitScript(() => { window.NYC311_CONFIG = { mapTimeoutMs: 1500 }; });
  await routes(page);
  let stall = true;
  await page.route(/gthc-hcne|borough-boundaries\.geojson/, (route) => (stall ? new Promise(() => {}) : route.fallback()));
  await page.goto(APP);
  await expect(page.locator(".status-card")).toHaveAttribute("data-loading", "false", { timeout: 15000 });
  await expect(page.locator("#status")).toContainText("Live data loaded");
  for (const sel of ["#apply-filters", "#refresh-button", "#download-csv", "#copy-link"]) await expect(page.locator(sel)).toBeEnabled();
  await expect(page.locator(".map-message")).toContainText("taking too long", { timeout: 5000 });
  await expect(page.locator("#retry-map")).toBeVisible();
  // Filters, table, CSV and share link still work with no map.
  await page.selectOption("#borough-select", "QUEENS");
  await page.click("#apply-filters");
  await expect(page.locator("#borough-data-table tbody tr")).toHaveCount(1);
  expect(new URL(page.url()).search).toBe("?borough=QUEENS");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#download-csv")]);
  expect(download.suggestedFilename()).toContain("queens");
  // Retry once the map service answers again.
  await expect(page.locator("#retry-map")).toBeVisible({ timeout: 5000 });
  stall = false;
  await page.click("#retry-map");
  await expect(page.locator("#borough-map path")).toHaveCount(5);
  await expect(page.locator("#retry-map")).toHaveCount(0);
});

test("Slow map: data and controls are ready before the map, which then draws", async ({ page }) => {
  await routes(page);
  await page.route(/gthc-hcne|borough-boundaries\.geojson/, async (route) => {
    await new Promise((r) => setTimeout(r, 3000));
    await route.fallback();
  });
  await page.goto(APP);
  await expect(page.locator(".status-card")).toHaveAttribute("data-loading", "false", { timeout: 15000 });
  await expect(page.locator("#borough-map path")).toHaveCount(0);
  await expect(page.locator(".map-message")).toContainText("Loading the map");
  await expect(page.locator("#refresh-button")).toBeEnabled();
  await expect(page.locator("#borough-map path")).toHaveCount(5, { timeout: 10000 });
});

// ---- PR #2 round 2: local boundaries and complaint-data time limit ----------------------

test("The map is drawn from the site's own boundary file; no request to the remote boundary API", async ({ page }) => {
  const mapRequests = [];
  page.on("request", (r) => { if (/gthc-hcne|borough-boundaries\.geojson/.test(r.url())) mapRequests.push(new URL(r.url()).pathname); });
  await routes(page);
  await page.goto(APP);
  await waitIdle(page);
  await expect(page.locator("#borough-map path")).toHaveCount(5);
  expect(mapRequests).toEqual(["/data/borough-boundaries.geojson"]);
  await expect(page.locator(".source-note")).toContainText("NYC Department of City Planning, version 26c");
});

test("Complaint data that stalls times out with a clear alert; Refresh Live Data recovers", async ({ page }) => {
  await page.addInitScript(() => { window.NYC311_CONFIG = { dataTimeoutMs: 1500 }; });
  await routes(page);
  let stall = true;
  await page.route("**/resource/erm2-nwe9.json**", (route) => (stall ? new Promise(() => {}) : route.fallback()));
  await page.goto(APP);
  await expect(page.getByRole("alert")).toContainText("did not respond within 2 seconds", { timeout: 10000 });
  await expect(page.locator("#refresh-button")).toBeEnabled();
  await expect(page.locator(".insight")).not.toContainText(/\d,\d{3}/);
  stall = false;
  await page.click("#refresh-button");
  await expect(page.locator(".insight")).toContainText("93,289", { timeout: 10000 });
  await expect(page.getByRole("alert")).toBeHidden();
});
