// Behavioural checks shared by the regression suite (must PASS on the corrected app)
// and the negative-control suite (must FAIL on the original commit 7358af8).
// Each check returns { pass, detail } so a failure explains itself.
import {
  loadApp,
  settle,
  isShown,
  text,
  currentChart,
  chartTotal,
  applyFilters
} from "./load-app.js";
import { createMockFetch } from "./mock-api.js";

const STATIC_CLAIM = /Bronx had the highest[^.]*during the selected time period/i;
const result = (pass, detail) => ({ pass: Boolean(pass), detail });
const $ = (ctx, id) => ctx.document.getElementById(id);
const insight = (ctx) => text(ctx.document.querySelector(".insight"));

/** Any visible text in the status/error area. */
function visibleStatus(ctx) {
  const els = [$(ctx, "status"), $(ctx, "error-message")].filter(Boolean);
  return els.filter(isShown).map(text).join(" ");
}

export const CHECKS = [
  // mustFailOn defaults to the original commit; see negative-control.test.js
  // ---- The six behavioural scenarios from the Phase 1 audit -------------------
  {
    id: "S1",
    title: "Default view loads live data; status, period and Refresh are visible",
    finding: "P1-2",
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl });
      const okInsight = /Bronx/.test(insight(ctx)) && /93,289/.test(insight(ctx));
      const shown = ["status", "date-range", "refresh-button"].every((id) => isShown($(ctx, id)));
      return result(okInsight && shown, `insight="${insight(ctx)}"; status/period/refresh shown=${shown}`);
    }
  },
  {
    id: "S2",
    title: "HTTP 503: visible, specific error and no unverified claim",
    finding: "P1-1, P1-2, P2-2",
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch({ mode: "http503" }).fetchImpl });
      const msg = visibleStatus(ctx);
      const pass = !STATIC_CLAIM.test(insight(ctx)) && !/\d{1,3},\d{3}/.test(insight(ctx)) &&
        /temporarily unavailable/i.test(msg) && /503/.test(msg);
      return result(pass, `insight="${insight(ctx)}"; visible status="${msg}"`);
    }
  },
  {
    id: "S3",
    title: "Network failure: visible connection error and no unverified claim",
    finding: "P1-1, P1-2",
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch({ mode: "offline" }).fetchImpl });
      const msg = visibleStatus(ctx);
      const pass = !STATIC_CLAIM.test(insight(ctx)) && /could not reach nyc open data/i.test(msg);
      return result(pass, `insight="${insight(ctx)}"; visible status="${msg}"`);
    }
  },
  {
    id: "S4",
    title: "ZIP 10463 spans two boroughs: insight total equals chart total (4,044)",
    finding: "P1-3",
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl });
      await applyFilters(ctx, { zip: "10463" });
      const total = chartTotal(currentChart(ctx));
      const pass = total === 4044 && /4,044/.test(insight(ctx)) && !/3,635 heat/.test(insight(ctx));
      return result(pass, `chart total=${total}; insight="${insight(ctx)}"`);
    }
  },
  {
    id: "S5",
    title: "ZIP containing a quote is rejected before any request is sent",
    finding: "P2-2",
    async run(dir) {
      const mock = createMockFetch();
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl });
      const before = mock.calls.length;
      await applyFilters(ctx, { zip: "10'45" });
      const sent = mock.calls.length - before;
      const msg = text($(ctx, "zip-error")) || visibleStatus(ctx);
      const pass = sent === 0 && /5-digit/i.test(msg) && !STATIC_CLAIM.test(insight(ctx));
      return result(pass, `requests sent=${sent}; message="${msg}"; insight="${insight(ctx)}"`);
    }
  },
  {
    id: "S6",
    title: "ZIP 'abcde' is rejected before any request is sent",
    finding: "P2-2",
    async run(dir) {
      const mock = createMockFetch();
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl });
      const before = mock.calls.length;
      await applyFilters(ctx, { zip: "abcde" });
      const sent = mock.calls.length - before;
      const zipInput = $(ctx, "zip-code");
      const pass = sent === 0 && zipInput.getAttribute("aria-invalid") === "true" &&
        /5-digit/i.test(text($(ctx, "zip-error")));
      return result(pass, `requests sent=${sent}; aria-invalid=${zipInput.getAttribute("aria-invalid")}`);
    }
  },

  // ---- Additional regression checks for the authorised findings -----------------
  {
    id: "R-P1-1a",
    title: "Page source carries no data claim before live data arrives",
    finding: "P1-1",
    async run(dir) {
      const mock = createMockFetch({ hold: () => true });
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl });
      const pass = !/Bronx|highest|\d{1,3},\d{3}/.test(insight(ctx));
      return result(pass, `insight while loading="${insight(ctx)}"`);
    }
  },
  {
    id: "R-P1-1b",
    title: "A failure after a success clears the earlier figures (no stale claim)",
    finding: "P1-1",
    async run(dir) {
      const mock = createMockFetch();
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl });
      mock.setMode("http503");
      await applyFilters(ctx, { borough: "QUEENS" });
      const mapText = text($(ctx, "borough-map"));
      const pass = !/93,289|36,316/.test(insight(ctx)) && !/93,289|36,316/.test(mapText);
      return result(pass, `insight="${insight(ctx)}"; map text="${mapText.slice(0, 80)}"`);
    }
  },
  {
    id: "R-P1-2",
    title: "Loading state is visible while a request is pending; updating regions are marked busy",
    finding: "P1-2, P2-7",
    async run(dir) {
      const mock = createMockFetch({ hold: (u) => !u.includes("gthc-hcne") });
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl });
      const status = $(ctx, "status");
      const mapCard = ctx.document.querySelector(".map-card");
      const card = ctx.document.querySelector(".status-card");
      const loadingFlag = card?.dataset.loading === "true" || card?.getAttribute("aria-busy") === "true";
      const pass = isShown(status) && /loading/i.test(text(status)) && loadingFlag &&
        mapCard.getAttribute("aria-busy") === "true" && $(ctx, "apply-filters").disabled;
      return result(pass, `status shown=${isShown(status)} "${text(status)}"; loading flag=${loadingFlag}; map aria-busy=${mapCard.getAttribute("aria-busy")}`);
    }
  },
  {
    id: "R-P1-4",
    title: "Requested period, latest available record and last refresh are distinguished",
    finding: "P1-4",
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl });
      const period = text($(ctx, "date-range"));
      const latest = text($(ctx, "data-through"));
      const refreshed = text($(ctx, "last-refreshed"));
      const pass = /January 1, 2026/.test(period) && /December 12, 2026/.test(period) &&
        /November 30, 2026/.test(latest) && /\d{1,2}:\d{2}/.test(refreshed) &&
        isShown($(ctx, "data-through"));
      return result(pass, `period="${period}"; latest="${latest}"; refreshed="${refreshed}"`);
    }
  },
  {
    id: "R-P1-5a",
    title: "Borough totals are available as a data table and in the map's accessible name",
    finding: "P1-5",
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl });
      const table = ctx.document.querySelector("#borough-data-table");
      const rows = [...(table?.querySelectorAll("tbody tr") || [])].map(text);
      const label = ctx.document.querySelector("#borough-map svg")?.getAttribute("aria-label") || "";
      const pass = rows.length === 5 && rows.some((r) => /Bronx\s*93,289/.test(r)) &&
        /Staten Island: 3,086/.test(label);
      return result(pass, `table rows=${JSON.stringify(rows)}; svg label="${label}"`);
    }
  },
  {
    id: "R-P1-5b",
    title: "ZIP chart values are available as a data table and in the canvas label",
    finding: "P1-5",
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl });
      await applyFilters(ctx, { zip: "10458" });
      const rows = [...ctx.document.querySelectorAll("#zip-data-table tbody tr")].map(text);
      const label = $(ctx, "complaints-chart").getAttribute("aria-label") || "";
      const pass = rows.some((r) => /No Heat Only\s*3,991|Heat Only\s*3,991/.test(r)) && /3,991/.test(label);
      return result(pass, `rows=${JSON.stringify(rows)}; canvas label="${label}"`);
    }
  },
  {
    id: "R-P1-6",
    title: "Map error text uses the light text colour (not dark-on-black)",
    finding: "P1-6",
    async run(dir) {
      const mock = createMockFetch();
      const ctx = await loadApp({
        dir,
        fetchImpl: (u) => (String(u).includes("gthc-hcne") ? Promise.reject(new TypeError("x")) : mock.fetchImpl(u))
      });
      const p = $(ctx, "borough-map").querySelector("p");
      const color = p ? ctx.window.getComputedStyle(p).color : "";
      const pass = Boolean(p) && color !== "" && !/rgb\(31, 41, 51\)|#1f2933/i.test(color) && !/^rgb\(0, 0, 0\)$/.test(color);
      return result(pass, `fallback text colour=${color || "(no fallback element)"}`);
    }
  },
  {
    id: "R-P2-1",
    title: "'HEAT ON IN SUMMER' is labelled by name, not as 'Other / Unspecified'",
    finding: "P2-1",
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl });
      await applyFilters(ctx, { zip: "10458" });
      const labels = currentChart(ctx)?.data.labels || [];
      const pass = labels.includes("Heat On in Summer") && !labels.some((l) => /Other/i.test(l));
      return result(pass, `labels=${JSON.stringify(labels)}`);
    }
  },
  {
    id: "R-P2-2",
    title: "Borough + ZIP mismatch explains the empty result accurately",
    finding: "P2-2",
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl });
      await applyFilters(ctx, { borough: "QUEENS", zip: "10458" });
      const msg = visibleStatus(ctx);
      const pass = /ZIP 10458/.test(msg) && /Queens/.test(msg) && /borough/i.test(msg);
      return result(pass, `status="${msg}"`);
    }
  },
  {
    id: "R-P2-7",
    title: "Concurrent loads download the borough GeoJSON only once",
    finding: "P2-7",
    async run(dir) {
      const mock = createMockFetch({ hold: (u) => u.includes("gthc-hcne") });
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl });
      ctx.document.getElementById("refresh-button").disabled = false; // force a second load
      ctx.document.getElementById("refresh-button").click();
      await settle();
      mock.held.forEach((h) => h.release());
      await settle();
      const geoCalls = mock.calls.filter((u) => u.includes("gthc-hcne")).length;
      return result(geoCalls === 1, `GeoJSON requests=${geoCalls}`);
    }
  },
  {
    id: "R-P2-8",
    title: "A slow earlier request cannot overwrite a newer selection",
    finding: "P2-8",
    async run(dir) {
      let holdNext = false;
      const mock = createMockFetch({ hold: (u) => holdNext && !u.includes("gthc-hcne") });
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl });
      holdNext = true;
      await applyFilters(ctx, { borough: "STATEN ISLAND" }); // held (slow)
      holdNext = false;
      ctx.document.getElementById("apply-filters").disabled = false; // simulate a second action
      await applyFilters(ctx, { borough: "", zip: "", type: "all" }); // fast
      mock.held.forEach((h) => h.release()); // slow response arrives last
      await settle();
      const pass = /Bronx/.test(insight(ctx)) && /93,289/.test(insight(ctx)) && !/Staten Island recorded/.test(insight(ctx));
      return result(pass, `final insight="${insight(ctx)}"`);
    }
  },
  {
    id: "R-EMPTY",
    title: "Empty API result shows an accurate empty state without stale numbers",
    finding: "P1-1",
    async run(dir) {
      const mock = createMockFetch();
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl });
      mock.setMode("empty");
      await applyFilters(ctx, { borough: "BRONX" });
      const msg = visibleStatus(ctx);
      const mapText = text($(ctx, "borough-map"));
      const pass = /no heat and hot water complaints/i.test(msg) && !/93,289/.test(mapText + insight(ctx));
      return result(pass, `status="${msg}"; map="${mapText.slice(0, 60)}"; insight="${insight(ctx)}"`);
    }
  },
  {
    id: "R-KEY",
    title: "Pressing Enter in the ZIP field applies the filters",
    finding: "P2-2",
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl });
      const { document, window } = ctx;
      document.getElementById("zip-code").value = "10458";
      const form = document.getElementById("zip-code").form;
      if (form) form.requestSubmit();
      await settle();
      return result(/ZIP code 10458/.test(insight(ctx)), `form=${Boolean(form)}; insight="${insight(ctx)}"`);
    }
  }
];

export function byId(id) {
  return CHECKS.find((c) => c.id === id);
}
