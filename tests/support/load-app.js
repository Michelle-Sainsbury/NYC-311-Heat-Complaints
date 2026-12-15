// Loads the static site (index.html + style.css + script.js) into jsdom exactly as
// shipped, with real D3, a recording Chart.js stand-in, a fixed clock and a mock API.
import { readFileSync } from "node:fs";
import { pkgFile } from "./paths.js";
import { JSDOM } from "jsdom";


const D3_SOURCE = readFileSync(pkgFile("d3/dist/d3.min.js"), "utf8");

export const APP_DIR = new URL("../../", import.meta.url);
export const BASELINE_DIR = new URL("../fixtures/baseline-7358af8/", import.meta.url);
export const PHASE2_DIR = new URL("../fixtures/phase2-candidate/", import.meta.url);
export const PRODUCTION_DIR = new URL("../fixtures/production-3c30962/", import.meta.url);

// 2026-12-12 6:00 PM in New York (tests run with TZ=America/New_York).
export const FIXED_NOW = new Date("2026-12-12T18:00:00-05:00").getTime();

export async function loadApp({ dir = APP_DIR, fetchImpl, now = FIXED_NOW, before, url = "https://nyc-311-heat-complaints.test/" } = {}) {
  const read = (name) => readFileSync(new URL(name, dir), "utf8");
  // Inline the stylesheet so computed styles (display, colour) behave as in a browser.
  const html = read("index.html")
    .replace(/<link[^>]+style\.css[^>]*>/, `<style>${read("style.css")}</style>`)
    .replace(/<script[^>]*src=[^>]*><\/script>/g, "");

  const dom = new JSDOM(html, {
    runScripts: "outside-only",
    pretendToBeVisual: true,
    url
  });
  const { window } = dom;
  const charts = [];

  window.eval(`(() => {
    const Real = Date; const T = ${now};
    class FixedDate extends Real {
      constructor(...a) { if (a.length) { super(...a); } else { super(T); } }
      static now() { return T; }
    }
    window.Date = FixedDate;
  })();`);
  window.fetch = fetchImpl;
  window.DOMException = window.DOMException || DOMException;
  window.eval(D3_SOURCE);

  class FakeChart {
    constructor(canvas, config) {
      this.canvas = canvas;
      this.config = config;
      this.data = config.data;
      this.destroyed = false;
      FakeChart.instances.set(canvas, this);
      charts.push(this);
    }
    destroy() {
      this.destroyed = true;
      FakeChart.instances.delete(this.canvas);
    }
    update() {}
    static getChart(canvas) {
      return FakeChart.instances.get(canvas);
    }
  }
  FakeChart.instances = new Map();
  window.Chart = FakeChart;
  window.console.error = () => {};

  if (before) before(window);
  window.eval(read("script.js"));
  await settle();
  return { window, document: window.document, charts, dom };
}

/** Lets pending promises, fetch mocks and renders finish. */
export async function settle(rounds = 40) {
  for (let i = 0; i < rounds; i += 1) await new Promise((r) => setTimeout(r, 0));
}

/** True when the element and all its ancestors are rendered. */
export function isShown(el) {
  if (!el) return false;
  for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
    if (node.hidden) return false;
    if (node.ownerDocument.defaultView.getComputedStyle(node).display === "none") return false;
  }
  return true;
}

export function text(el) {
  return (el?.textContent || "").replace(/\s+/g, " ").trim();
}

export function currentChart(ctx) {
  const live = ctx.charts.filter((c) => !c.destroyed);
  return live[live.length - 1];
}

export function chartTotal(chart) {
  return chart ? chart.data.datasets[0].data.reduce((s, v) => s + Number(v), 0) : null;
}

/** Fills the filters and applies them the way a user does (click on Apply Filters). */
export async function applyFilters(ctx, { borough = "", zip = "", type = "all" } = {}) {
  const { document, window } = ctx;
  document.getElementById("borough-select").value = borough;
  document.getElementById("zip-code").value = zip;
  document.getElementById("complaint-filter").value = type;
  document
    .getElementById("apply-filters")
    .dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
  await settle();
}
