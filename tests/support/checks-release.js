// Checks for the release corrections authorized on 2026-12-13 (A–F and P3-3).
// Each must PASS on the corrected app and FAIL on the versions listed in mustFailOn.
import { loadApp, settle, isShown, text, applyFilters } from "./load-app.js";
import { createMockFetch, syntheticFixture } from "./mock-api.js";

const result = (pass, detail) => ({ pass: Boolean(pass), detail });
const $ = (ctx, id) => ctx.document.getElementById(id);
const insight = (ctx) => text(ctx.document.querySelector(".insight"));

/** Clicks Download CSV and returns { name, text } of the file the page creates. */
async function captureCsv(ctx) {
  const { window } = ctx;
  let blob = null;
  let name = "";
  window.URL.createObjectURL = (b) => { blob = b; return "blob:test"; };
  window.URL.revokeObjectURL = () => {};
  const origClick = window.HTMLAnchorElement.prototype.click;
  window.HTMLAnchorElement.prototype.click = function () { name = this.download; };
  $(ctx, "download-csv")?.click();
  window.HTMLAnchorElement.prototype.click = origClick;
  return { name, text: blob ? await blob.text() : "" };
}

const parseCsv = (csv) => csv.trim().split(/\r\n/).map((l) => l.split(","));

export const RELEASE_CHECKS = [
  {
    id: "L-OPEN-LINK",
    title: "A shared link (?zip=10463&type=heat) opens with those filters applied",
    finding: "P3-3",
    mustFailOn: ["7358af8", "phase2"],
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl, url: "https://nyc-311-heat-complaints.test/?zip=10463&type=heat" });
      const pass = /ZIP code 10463 recorded 2,501 heat-only/.test(insight(ctx)) && $(ctx, "complaint-filter").value === "heat";
      return result(pass, `insight="${insight(ctx).slice(0, 80)}"`);
    }
  },
  {
    id: "L-BAD-LINK",
    title: "Invalid link settings are ignored, named in the status, and the default view loads",
    finding: "P3-3",
    mustFailOn: ["7358af8", "phase2"],
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl, url: "https://nyc-311-heat-complaints.test/?zip=10a58&borough=GOTHAM" });
      const status = text($(ctx, "status"));
      const pass = /93,289/.test(insight(ctx)) && /borough and ZIP code settings were not valid, so they were ignored/.test(status) && $(ctx, "zip-code").value === "";
      return result(pass, `status="${status}"; insight="${insight(ctx).slice(0, 60)}"`);
    }
  },
  {
    id: "L-ADDRESS",
    title: "The address bar reflects the applied selection after Apply Filters",
    finding: "P3-3",
    mustFailOn: ["7358af8", "phase2"],
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl });
      await applyFilters(ctx, { borough: "QUEENS", type: "hot-water" });
      const search = ctx.window.location.search;
      await applyFilters(ctx, { zip: "1045" }); // invalid: must not change the address
      const after = ctx.window.location.search;
      const pass = search === "?borough=QUEENS&type=hot-water" && after === search;
      return result(pass, `after apply="${search}"; after invalid ZIP="${after}"`);
    }
  },
  {
    id: "L-COPY",
    title: "Copy link copies the last applied selection and confirms it in the status",
    finding: "P3-3",
    mustFailOn: ["7358af8", "phase2"],
    async run(dir) {
      let copied = "";
      const ctx = await loadApp({
        dir,
        fetchImpl: createMockFetch().fetchImpl,
        before: (w) => Object.defineProperty(w.navigator, "clipboard", { value: { writeText: async (t) => { copied = t; } }, configurable: true })
      });
      await applyFilters(ctx, { zip: "10458" });
      ctx.document.getElementById("zip-code").value = "99999"; // typed but not applied
      $(ctx, "copy-link")?.click();
      await settle();
      const pass = copied === "https://nyc-311-heat-complaints.test/?zip=10458" && /Link copied/.test(text($(ctx, "status")));
      return result(pass, `copied="${copied}"; status="${text($(ctx, "status"))}"`);
    }
  },
  {
    id: "C-BOROUGH",
    title: "Borough CSV matches the table and lists 'Unspecified' records separately",
    finding: "P3-3",
    mustFailOn: ["7358af8", "phase2"],
    async run(dir) {
      const fixture = syntheticFixture({ unspecified: 7 });
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch({ fixture }).fetchImpl });
      const { name, text: csv } = await captureCsv(ctx);
      const rows = parseCsv(csv);
      const table = [...ctx.document.querySelectorAll("#borough-data-table tbody tr")].map((tr) =>
        [...tr.children].map((td) => text(td).replace(/,/g, "")));
      const boroughRows = rows.filter((r) => r[0] === "Borough").map((r) => [r[1], r[2]]);
      const pass = rows[0]?.[0] === "view" && JSON.stringify(boroughRows) === JSON.stringify(table) &&
        rows.some((r) => r[0] === "Not in borough totals" && r[2] === "7") &&
        rows.slice(1).every((r) => r[3] === "All heat and hot water complaints" && r[4] === "All boroughs" && r[6] === "2026-01-01" && r[7] === "2026-12-12") &&
        name === "nyc311-heat-hot-water_all-boroughs_all_2026-12-12.csv";
      return result(pass, `file=${name}; rows=${JSON.stringify(rows.slice(0, 3))}…`);
    }
  },
  {
    id: "C-ZIP",
    title: "ZIP CSV has the total and categories, and the categories add up to the total",
    finding: "P3-3",
    mustFailOn: ["7358af8", "phase2"],
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl });
      await applyFilters(ctx, { zip: "10463" });
      const { name, text: csv } = await captureCsv(ctx);
      const rows = parseCsv(csv);
      const total = Number(rows.find((r) => r[0] === "ZIP total")?.[2]);
      const sum = rows.filter((r) => r[0] === "ZIP category").reduce((s, r) => s + Number(r[2]), 0);
      const pass = total === 4044 && sum === 4044 && rows.every((r, i) => i === 0 || r[5] === "10463") && name.includes("zip-10463");
      return result(pass, `file=${name}; total=${total}; categories sum=${sum}`);
    }
  },
  {
    id: "C-STATES",
    title: "Download and Copy are disabled while loading and after a failure; CSV disabled for an empty result",
    finding: "P3-3",
    mustFailOn: ["7358af8", "phase2"],
    async run(dir) {
      const held = createMockFetch({ hold: (u) => !u.includes("gthc-hcne") });
      const loading = await loadApp({ dir, fetchImpl: held.fetchImpl });
      const duringLoad = [$(loading, "download-csv")?.disabled, $(loading, "copy-link")?.disabled];
      const mock = createMockFetch();
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl });
      const afterOk = [$(ctx, "download-csv")?.disabled, $(ctx, "copy-link")?.disabled];
      mock.setMode("empty");
      await applyFilters(ctx, { borough: "BRONX" });
      const afterEmpty = [$(ctx, "download-csv")?.disabled, $(ctx, "copy-link")?.disabled];
      mock.setMode("http503");
      await applyFilters(ctx, { borough: "BRONX" });
      const afterError = [$(ctx, "download-csv")?.disabled, $(ctx, "copy-link")?.disabled];
      const pass = JSON.stringify([duringLoad, afterOk, afterEmpty, afterError]) ===
        JSON.stringify([[true, true], [false, false], [true, false], [true, true]]);
      return result(pass, `[csv, copy] loading=${duringLoad} ok=${afterOk} empty=${afterEmpty} error=${afterError}`);
    }
  },
  {
    id: "B-UNUSED",
    title: "Unused code removed: no renderChart, no inline styles or <style> block in the page",
    finding: "P2-6",
    mustFailOn: ["7358af8", "phase2"],
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl });
      const html = ctx.document.documentElement.outerHTML;
      const inline = ctx.document.querySelectorAll("[style]:not(#complaints-chart):not(.map-card):not(.chart-card)").length;
      const styleBlocks = [...ctx.document.querySelectorAll("style")].filter((s) => !s.textContent.includes(".status-card") && !s.textContent.includes(".page-header")).length;
      const pass = typeof ctx.window.renderChart === "undefined" && inline === 0 && styleBlocks === 0 && /class="footer-cta"/.test(html);
      return result(pass, `renderChart=${typeof ctx.window.renderChart}; inline-styled elements=${inline}; extra <style> blocks=${styleBlocks}`);
    }
  }
];
