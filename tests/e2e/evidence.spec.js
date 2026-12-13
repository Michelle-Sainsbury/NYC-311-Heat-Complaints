// Evidence capture (not run in CI): before/after screenshots with live NYC Open Data,
// failure-state screenshots, and an axe comparison. Run: EVIDENCE=1 npx playwright test e2e/evidence.spec.js
import { test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { writeFileSync, mkdirSync } from "node:fs";
import { APP, BASELINE, PHASE2, routes, waitIdle } from "./support.js";

test.skip(!process.env.EVIDENCE, "evidence capture runs only when EVIDENCE=1");
const OUT = new URL("../artifacts/screenshots/", import.meta.url);
mkdirSync(OUT, { recursive: true });
const shot = (page, name, opts = {}) => page.screenshot({ path: new URL(`${name}.png`, OUT).pathname, ...opts });
const SIZES = { desktop: { width: 1280, height: 900 }, tablet: { width: 768, height: 1024 }, mobile: { width: 375, height: 812 } };

for (const [label, url] of [["before", BASELINE], ["after", APP]]) {
  for (const [size, vp] of Object.entries(SIZES)) {
    test(`${label} ${size} full page, live data`, async ({ page }) => {
      await page.setViewportSize(vp);
      await routes(page, "live");
      await page.goto(url);
      await waitIdle(page);
      await shot(page, `${label}-${size}-full`, { fullPage: true });
    });
  }

  test(`${label} ZIP 10463, live data`, async ({ page }) => {
    await page.setViewportSize(SIZES.desktop);
    await routes(page, "live");
    await page.goto(url);
    await waitIdle(page);
    await page.fill("#zip-code", "10463");
    await page.click("#apply-filters");
    await page.waitForTimeout(300);
    await waitIdle(page);
    await page.waitForTimeout(1500); // let Chart.js finish its bar animation
    await shot(page, `${label}-zip-10463`, { fullPage: true });
  });

  test(`${label} API failure (HTTP 503)`, async ({ page }) => {
    await page.setViewportSize(SIZES.desktop);
    await routes(page, "http503");
    await page.goto(url);
    await page.waitForTimeout(1500);
    await shot(page, `${label}-error-503`, { fullPage: true });
  });

  test(`${label} loading state`, async ({ page }) => {
    await page.setViewportSize(SIZES.desktop);
    await routes(page, "hold");
    await page.goto(url);
    await page.waitForTimeout(800);
    await shot(page, `${label}-loading`, { fullPage: true });
  });

  test(`${label} invalid ZIP`, async ({ page }) => {
    await page.setViewportSize(SIZES.mobile);
    await routes(page);
    await page.goto(url);
    await waitIdle(page);
    await page.fill("#zip-code", "10'45");
    await page.click("#apply-filters");
    await page.waitForTimeout(1200);
    await shot(page, `${label}-invalid-zip-mobile`, { fullPage: true });
  });

  test(`${label} axe summary`, async ({ page }) => {
    await routes(page);
    await page.goto(url);
    await waitIdle(page);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    writeFileSync(new URL(`axe-${label}.json`, OUT), JSON.stringify(r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help })), null, 1));
  });
}

// Final corrections: the Phase 2 candidate vs the corrected app, for the changed states.
for (const [label, url] of [["phase2", PHASE2], ["final", APP]]) {
  test(`${label} invalid ZIP after results (desktop)`, async ({ page }) => {
    await page.setViewportSize(SIZES.desktop);
    await routes(page);
    await page.goto(url);
    await waitIdle(page);
    await page.fill("#zip-code", "10a58");
    await page.click("#apply-filters");
    await page.waitForTimeout(800);
    await shot(page, `${label}-invalid-zip-desktop`, { fullPage: true });
  });

  test(`${label} borough view with population note (live data)`, async ({ page }) => {
    await page.setViewportSize(SIZES.desktop);
    await routes(page, "live");
    await page.goto(url);
    await waitIdle(page);
    await shot(page, `${label}-desktop-live`, { fullPage: true });
  });
}
