// Map-reliability checks (production incident 2026-12-15: the borough-map request stalled in
// Safari and the status panel stayed on "Loading…" with Refresh disabled).
// Each must PASS on the corrected app and FAIL on the versions in mustFailOn — including the
// production code at 3c30962 — so the suite proves it detects the defect.
import { loadApp, settle, isShown, text, applyFilters, currentChart, chartTotal } from "./load-app.js";
import { createMockFetch } from "./mock-api.js";

const result = (pass, detail) => ({ pass: Boolean(pass), detail });
const $ = (ctx, id) => ctx.document.getElementById(id);
const insight = (ctx) => text(ctx.document.querySelector(".insight"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Short map timeout for tests; production uses the 20-second default. */
const fastTimeout = (ms = 150) => (w) => { w.NYC311_CONFIG = { mapTimeoutMs: ms }; };

function controlsUsable(ctx) {
  return {
    loadingDone: ctx.document.querySelector(".status-card")?.dataset.loading === "false",
    apply: !$(ctx, "apply-filters").disabled,
    refresh: !$(ctx, "refresh-button").disabled,
    csv: !$(ctx, "download-csv")?.disabled,
    copy: !$(ctx, "copy-link")?.disabled,
    tableRows: ctx.document.querySelectorAll("#borough-data-table tbody tr").length
  };
}
const allUsable = (c) => c.loadingDone && c.apply && c.refresh && c.csv && c.copy && c.tableRows === 5;

export const MAP_CHECKS = [
  {
    id: "M-STALL",
    title: "A map request that never completes does not block the data, status, filters or exports",
    finding: "Incident 2026-12-15",
    mustFailOn: ["production"],
    async run(dir) {
      const mock = createMockFetch({ geo: ["stall", "stall", "stall"] });
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl }); // default 20 s timeout
      const c = controlsUsable(ctx);
      const pass = allUsable(c) && /93,289/.test(insight(ctx)) && /loaded/i.test(text($(ctx, "status")));
      return result(pass, `${JSON.stringify(c)}; status="${text($(ctx, "status"))}"`);
    }
  },
  {
    id: "M-TIMEOUT",
    title: "A stalled map request times out, is aborted, and shows a fallback with a Retry button",
    finding: "Incident 2026-12-15",
    mustFailOn: ["production"],
    async run(dir) {
      const mock = createMockFetch({ geo: ["stall"] });
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl, before: fastTimeout() });
      await wait(400);
      await settle();
      const msg = text(ctx.document.querySelector(".map-message"));
      const retry = $(ctx, "retry-map");
      const aborted = mock.signals.some((s) => s.aborted);
      const pass = /taking too long|could not be loaded/i.test(msg) && isShown(retry) && aborted &&
        /map/i.test(text($(ctx, "status"))) && allUsable(controlsUsable(ctx));
      return result(pass, `message="${msg}"; retry shown=${isShown(retry)}; request aborted=${aborted}; status="${text($(ctx, "status"))}"`);
    }
  },
  {
    id: "M-RETRY",
    title: "Retry map after a timeout fetches again and draws the five boroughs",
    finding: "Incident 2026-12-15",
    mustFailOn: ["production"],
    async run(dir) {
      const mock = createMockFetch({ geo: ["stall", "ok"] });
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl, before: fastTimeout() });
      await wait(400);
      await settle();
      $(ctx, "retry-map")?.click();
      await settle();
      const paths = ctx.document.querySelectorAll("#borough-map path").length;
      const geoCalls = mock.calls.filter((u) => u.includes("gthc-hcne")).length;
      const pass = paths === 5 && geoCalls === 2 && !isShown($(ctx, "retry-map")) &&
        ctx.document.querySelector(".map-card").getAttribute("aria-busy") === "false";
      return result(pass, `map paths=${paths}; GeoJSON requests=${geoCalls}; retry visible=${isShown($(ctx, "retry-map"))}`);
    }
  },
  {
    id: "M-FAIL-RETRY",
    title: "A failed map request shows the fallback; Refresh Live Data also retries the map",
    finding: "Incident 2026-12-15",
    mustFailOn: ["production"],
    async run(dir) {
      const mock = createMockFetch({ geo: ["fail", "ok"] });
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl });
      const fallback = isShown($(ctx, "retry-map")) && /could not be loaded/i.test(text(ctx.document.querySelector(".map-message")));
      $(ctx, "refresh-button").click();
      await settle();
      const paths = ctx.document.querySelectorAll("#borough-map path").length;
      return result(fallback && paths === 5, `fallback with retry=${fallback}; map paths after Refresh=${paths}`);
    }
  },
  {
    id: "M-SLOW",
    title: "On a slow connection the data and controls are ready before the map arrives",
    finding: "Incident 2026-12-15",
    mustFailOn: ["production"],
    async run(dir) {
      const mock = createMockFetch({ geo: [{ delay: 300 }] });
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl, before: fastTimeout(5000) });
      const during = controlsUsable(ctx);
      const mapBusy = ctx.document.querySelector(".map-card").getAttribute("aria-busy");
      const loadingNote = text(ctx.document.querySelector(".map-message"));
      await wait(450);
      await settle();
      const paths = ctx.document.querySelectorAll("#borough-map path").length;
      const pass = allUsable(during) && mapBusy === "true" && /loading the map/i.test(loadingNote) && paths === 5;
      return result(pass, `while map loading: ${JSON.stringify(during)}, map aria-busy=${mapBusy}, note="${loadingNote}"; paths after=${paths}`);
    }
  },
  {
    id: "M-FEATURES",
    title: "With the map unavailable: ZIP chart, borough filter, table, CSV and share link all work",
    finding: "Incident 2026-12-15",
    mustFailOn: ["production"],
    async run(dir) {
      let copied = "";
      const mock = createMockFetch({ geo: ["stall", "stall", "stall", "stall"] });
      const ctx = await loadApp({
        dir,
        fetchImpl: mock.fetchImpl,
        before: (w) => Object.defineProperty(w.navigator, "clipboard", { value: { writeText: async (t) => { copied = t; } }, configurable: true })
      });
      await applyFilters(ctx, { zip: "10463" });
      const zipTotal = chartTotal(currentChart(ctx));
      await applyFilters(ctx, { borough: "QUEENS", zip: "" });
      const rows = [...ctx.document.querySelectorAll("#borough-data-table tbody tr")].map(text);
      let csvName = "";
      ctx.window.URL.createObjectURL = () => "blob:x";
      ctx.window.URL.revokeObjectURL = () => {};
      const orig = ctx.window.HTMLAnchorElement.prototype.click;
      ctx.window.HTMLAnchorElement.prototype.click = function () { csvName = this.download; };
      $(ctx, "download-csv")?.click();
      ctx.window.HTMLAnchorElement.prototype.click = orig;
      $(ctx, "copy-link")?.click();
      await settle();
      const pass = zipTotal === 4044 && rows.length === 1 && /Queens\s*36,316/.test(rows[0] || "") &&
        /queens/.test(csvName) && copied.endsWith("?borough=QUEENS") && ctx.window.location.search === "?borough=QUEENS";
      return result(pass, `ZIP total=${zipTotal}; rows=${JSON.stringify(rows)}; csv=${csvName}; copied=${copied}`);
    }
  },
  {
    id: "M-STALE",
    title: "A late map response draws only the newest selection (no stale or duplicate map)",
    finding: "Incident 2026-12-15",
    mustFailOn: [],
    async run(dir) {
      const mock = createMockFetch({ hold: (u) => u.includes("gthc-hcne") });
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl, before: fastTimeout(5000) });
      $(ctx, "apply-filters").disabled = false; // production keeps it disabled; force a second selection
      await applyFilters(ctx, { borough: "BRONX" });
      mock.held.forEach((h) => h.release());
      await settle();
      const svgs = ctx.document.querySelectorAll("#borough-map svg").length;
      const title = text($(ctx, "map-title"));
      const labels = [...ctx.document.querySelectorAll("#borough-map text")].map(text).filter((t) => /\d/.test(t));
      const pass = svgs === 1 && title === "Bronx Complaints" && labels.length === 1 && labels[0] === "93,289";
      return result(pass, `svgs=${svgs}; title="${title}"; count labels=${JSON.stringify(labels)}`);
    }
  },
  {
    id: "M-OVERLAP",
    title: "Overlapping loads share one in-flight map download; a timed-out download is not reused",
    finding: "Incident 2026-12-15",
    mustFailOn: ["production"],
    async run(dir) {
      const mock = createMockFetch({ geo: ["stall", "ok"] });
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl, before: fastTimeout(300) });
      $(ctx, "refresh-button").disabled = false;
      $(ctx, "refresh-button").click(); // second load while the first map download is in flight
      await settle();
      const inFlight = mock.calls.filter((u) => u.includes("gthc-hcne")).length;
      await wait(500); // first download times out
      await settle();
      $(ctx, "refresh-button").click(); // a new load must start a fresh download
      await settle();
      const total = mock.calls.filter((u) => u.includes("gthc-hcne")).length;
      const paths = ctx.document.querySelectorAll("#borough-map path").length;
      return result(inFlight === 1 && total === 2 && paths === 5, `downloads while overlapping=${inFlight}; after timeout + refresh=${total}; paths=${paths}`);
    }
  }
];
