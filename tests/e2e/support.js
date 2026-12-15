// Browser-test helpers: serve CDN files from the installed npm packages (the browser
// still enforces the page's SRI hashes) and answer NYC Open Data from fixtures.
import { readFileSync } from "node:fs";
import { pkgFile } from "../support/paths.js";
import { answer } from "../support/mock-api.js";

export const APP = "http://127.0.0.1:4173/";
export const BASELINE = "http://127.0.0.1:4174/";
export const PHASE2 = "http://127.0.0.1:4175/";
const CORS = { "access-control-allow-origin": "*" };
const CHART = readFileSync(pkgFile("chart.js/dist/chart.umd.min.js"));
const D3 = readFileSync(pkgFile("d3/dist/d3.min.js"));

/**
 * mode: "mock" (fixtures) | "live" (real NYC Open Data) | "http503" | "offline" | "empty" | "hold"
 * Returns { release } for "hold".
 */
export async function routes(page, mode = "mock") {
  await page.route("https://cdn.jsdelivr.net/**", (route) => {
    const url = route.request().url();
    const body = url.includes("chart.js") ? CHART : url.includes("d3") ? D3 : null;
    if (!body) return route.abort();
    return route.fulfill({ status: 200, body, headers: { ...CORS, "content-type": "application/javascript" } });
  });

  const held = [];
  await page.route("https://data.cityofnewyork.us/**", async (route) => {
    const url = route.request().url();
    const isGeo = url.includes("gthc-hcne") || url.includes("borough-boundaries.geojson");
    const fulfillMock = () => {
      const r = answer(url);
      return r.text().then((body) =>
        route.fulfill({ status: r.status, body, headers: { ...CORS, "content-type": "application/json" } })
      );
    };
    if (mode === "live") return route.continue();
    if (isGeo) return fulfillMock();
    if (mode === "http503") return route.fulfill({ status: 503, body: "{}", headers: CORS });
    if (mode === "offline") return route.abort("internetdisconnected");
    if (mode === "empty") return route.fulfill({ status: 200, body: "[]", headers: { ...CORS, "content-type": "application/json" } });
    if (mode === "hold") return new Promise((resolve) => held.push(() => fulfillMock().then(resolve)));
    return fulfillMock();
  });
  return { release: () => held.splice(0).forEach((f) => f()) };
}

export async function fixClock(page) {
  await page.clock.setFixedTime(new Date("2026-12-12T18:00:00-05:00"));
}

export async function waitIdle(page) {
  await page.waitForFunction(() => {
    const card = document.querySelector(".status-card");
    return card ? (card.dataset.loading ?? card.getAttribute("aria-busy")) === "false" : /loaded|could not|No /.test(document.getElementById("status")?.textContent || "");
  }, null, { timeout: 45000 });
  await page.waitForTimeout(300);
}
