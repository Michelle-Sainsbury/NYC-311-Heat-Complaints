// Data accuracy: the app's displayed figures equal totals computed directly from the
// captured NYC Open Data rows, for every borough, ZIP and complaint-type combination.
import { describe, it, expect } from "vitest";
import { loadApp, applyFilters, text, currentChart, chartTotal } from "../support/load-app.js";
import { createMockFetch, FIXTURE } from "../support/mock-api.js";

const FILTERS = { all: null, heat: "NO HEAT", "hot-water": "NO HOT WATER", both: "NO HEAT AND NO HOT WATER" };
const BOROUGHS = ["BRONX", "BROOKLYN", "MANHATTAN", "QUEENS", "STATEN ISLAND"];
const fmt = (n) => new Intl.NumberFormat("en-US").format(n);
const sum = (rows, pred) => rows.filter(pred).reduce((s, r) => s + Number(r.n), 0);
const typeMatch = (t) => (r) => !FILTERS[t] || r.descriptor_2 === FILTERS[t];

describe("borough figures reconcile with the source rows", () => {
  for (const type of Object.keys(FILTERS)) {
    it(`map and table show the expected five totals for "${type}"`, async () => {
      const ctx = await loadApp({ fetchImpl: createMockFetch().fetchImpl });
      await applyFilters(ctx, { type });
      const rows = [...ctx.document.querySelectorAll("#borough-data-table tbody tr")].map((tr) =>
        [...tr.children].map(text)
      );
      for (const b of BOROUGHS) {
        const expected = sum(FIXTURE.citywide, (r) => r.borough === b && typeMatch(type)(r));
        const name = b.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
        expect(rows).toContainEqual([name, fmt(expected)]);
      }
    });
  }

  for (const b of BOROUGHS) {
    it(`single-borough insight for ${b} equals the source total`, async () => {
      const ctx = await loadApp({ fetchImpl: createMockFetch().fetchImpl });
      await applyFilters(ctx, { borough: b });
      const expected = sum(FIXTURE.citywide, (r) => r.borough === b);
      expect(text(ctx.document.querySelector(".insight"))).toContain(`recorded ${fmt(expected)} heat and hot water`);
    });
  }
});

describe("ZIP figures reconcile with the source rows", () => {
  for (const zip of Object.keys(FIXTURE.zips)) {
    for (const type of Object.keys(FILTERS)) {
      it(`ZIP ${zip} "${type}": insight total = chart total = source total`, async () => {
        const ctx = await loadApp({ fetchImpl: createMockFetch().fetchImpl });
        await applyFilters(ctx, { zip, type });
        const expected = sum(FIXTURE.zips[zip], typeMatch(type));
        expect(chartTotal(currentChart(ctx))).toBe(expected);
        expect(text(ctx.document.querySelector(".insight"))).toContain(`recorded ${fmt(expected)} `);
      });
    }
  }
});
