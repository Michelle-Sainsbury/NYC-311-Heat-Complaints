// Checks for the Phase 2 final corrections (Atlas review, 2026-12-12).
// Each must PASS on the corrected app and FAIL on every version listed in mustFailOn,
// proving the suite detects the defect in the version where it was found.
import { loadApp, settle, isShown, text, currentChart, chartTotal, applyFilters } from "./load-app.js";
import { createMockFetch, syntheticFixture } from "./mock-api.js";

const result = (pass, detail) => ({ pass: Boolean(pass), detail });
const $ = (ctx, id) => ctx.document.getElementById(id);
const insight = (ctx) => text(ctx.document.querySelector(".insight"));

const BOROUGHS = [
  ["BRONX", "The Bronx"],
  ["BROOKLYN", "Brooklyn"],
  ["MANHATTAN", "Manhattan"],
  ["QUEENS", "Queens"],
  ["STATEN ISLAND", "Staten Island"]
];

/** Records every text change of the page's live regions, in order. */
function recordAnnouncements(ctx) {
  const log = [];
  const regions = [...ctx.document.querySelectorAll('[aria-live], [role="status"], [role="alert"]')];
  const observer = new ctx.window.MutationObserver(() => {
    for (const r of regions) {
      const t = text(r);
      const key = `${r.id || r.className}:${t}`;
      if (t && !r.hidden && log[log.length - 1] !== key) log.push(key);
    }
  });
  regions.forEach((r) =>
    observer.observe(r, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["hidden"] })
  );
  return { log, regions };
}

const grammarChecks = BOROUGHS.map(([code, expected]) => ({
  id: `G-${code.replace(" ", "_")}`,
  title: `Insight grammar for ${expected}: "${expected} had the highest…" and "${expected} recorded…"`,
  finding: "Final-1",
  mustFailOn: code === "BRONX" ? ["7358af8", "phase2"] : ["phase2"],
  async run(dir) {
    const fixture = syntheticFixture({ leader: code });
    const ctx = await loadApp({ dir, fetchImpl: createMockFetch({ fixture }).fetchImpl });
    const highest = insight(ctx);
    await applyFilters(ctx, { borough: code });
    const single = insight(ctx);
    const wrongArticle = code !== "BRONX" && /\bThe (Brooklyn|Manhattan|Queens|Staten Island)\b/.test(highest + single);
    const pass = highest.startsWith(`${expected} had the highest`) && single.startsWith(`${expected} recorded`) && !wrongArticle;
    return result(pass, `highest="${highest.slice(0, 60)}…"; single="${single.slice(0, 50)}…"`);
  }
}));

export const FINAL_CHECKS = [
  ...grammarChecks,
  {
    id: "V-UNAPPLIED",
    title: "After an invalid ZIP, results are marked as the last applied selection, not current",
    finding: "Final-3",
    mustFailOn: ["7358af8", "phase2"],
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl });
      await applyFilters(ctx, { borough: "", zip: "10a58", type: "heat" });
      const applied = text($(ctx, "applied-selection"));
      const marked = [".insight-card", ".map-card"].every(
        (s) => ctx.document.querySelector(s)?.dataset.unapplied === "true"
      );
      const status = text($(ctx, "status"));
      const note = ctx.document.getElementById("unapplied-note");
      const okAfterInvalid = isShown(note) && /Not updated/.test(text(note)) && /All boroughs/.test(applied) && /all heat and hot water/i.test(applied) &&
        isShown($(ctx, "applied-selection")) && marked && /last applied selection/i.test(status);
      await applyFilters(ctx, { borough: "", zip: "", type: "heat" });
      const cleared = [".insight-card", ".map-card"].every(
        (s) => ctx.document.querySelector(s)?.dataset.unapplied !== "true"
      );
      const appliedAfter = text($(ctx, "applied-selection"));
      const pass = okAfterInvalid && cleared && !isShown(note) && /heat-only|heat only/i.test(appliedAfter);
      return result(pass, `applied="${applied}"; marked=${marked}; status="${status}"; cleared=${cleared}; after="${appliedAfter}"`);
    }
  },
  {
    id: "A-REGIONS",
    title: "One polite live region and one alert; the insight is not separately announced",
    finding: "Final-4",
    mustFailOn: ["phase2"],
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl });
      const polite = [...ctx.document.querySelectorAll('[aria-live="polite"], [role="status"]')];
      const insightLive = ctx.document.querySelector(".insight").hasAttribute("aria-live");
      const busyAncestor = $(ctx, "status").closest('[aria-busy="true"]');
      const pass = polite.length === 1 && polite[0].id === "status" && !insightLive && !busyAncestor &&
        ctx.document.querySelectorAll('[role="alert"]').length === 1;
      return result(pass, `polite regions=${polite.map((e) => e.id || e.className).join(",")}; insight aria-live=${insightLive}`);
    }
  },
  {
    id: "A-LOAD-SEQUENCE",
    title: "Load announces 'loading' then 'loaded' once each, with nothing duplicated",
    finding: "Final-4",
    mustFailOn: ["phase2"],
    async run(dir) {
      let release;
      let blocked = false;
      const gate = new Promise((r) => (release = r));
      const mock = createMockFetch();
      const fetchImpl = async (u) => { if (blocked) await gate; return mock.fetchImpl(u); };
      const ctx = await loadApp({ dir, fetchImpl });
      blocked = true;
      const rec = recordAnnouncements(ctx);
      ctx.document.getElementById("refresh-button").click();
      await settle();
      release();
      await settle();
      const statusMsgs = rec.log.filter((k) => k.startsWith("status:"));
      const otherLive = rec.log.filter((k) => !k.startsWith("status:"));
      const pass = statusMsgs.some((k) => /Loading/.test(k)) && /loaded/i.test(statusMsgs[statusMsgs.length - 1] || "") &&
        new Set(statusMsgs).size === statusMsgs.length && otherLive.length === 0;
      return result(pass, `announcements=${JSON.stringify(rec.log)}`);
    }
  },
  {
    id: "A-ERROR-ONCE",
    title: "A failure is announced once (alert), not also as a status message",
    finding: "Final-4",
    mustFailOn: ["phase2"],
    async run(dir) {
      const mock = createMockFetch();
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl });
      const rec = recordAnnouncements(ctx);
      mock.setMode("http503");
      await applyFilters(ctx, { borough: "QUEENS" });
      const alert = text($(ctx, "error-message"));
      const statusAfter = text($(ctx, "status"));
      const failureMsgs = rec.log.filter((k) => /could not|unavailable/i.test(k));
      const pass = /HTTP 503/.test(alert) && !/could not|unavailable/i.test(statusAfter) && failureMsgs.length === 1;
      return result(pass, `alert="${alert}"; status after="${statusAfter}"; failure announcements=${JSON.stringify(failureMsgs)}`);
    }
  },
  {
    id: "A-VALIDATION-ONCE",
    title: "Invalid ZIP: reason given once (field description), status says what was not applied",
    finding: "Final-4",
    mustFailOn: ["7358af8"],
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl });
      await applyFilters(ctx, { zip: "1045" });
      const zip = $(ctx, "zip-code");
      const describedBy = ctx.document.getElementById(zip.getAttribute("aria-describedby") || "");
      const reason = text(describedBy);
      const status = text($(ctx, "status"));
      const pass = /5-digit/.test(reason) && !/5-digit/.test(status) && /not applied/i.test(status) &&
        ctx.document.activeElement === zip;
      return result(pass, `field description="${reason}"; status="${status}"`);
    }
  },
  {
    id: "U-ZIP",
    title: "Synthetic 'Unspecified' records are retained in the ZIP total, chart and table",
    finding: "Final-5",
    mustFailOn: ["7358af8"],
    async run(dir) {
      const fixture = syntheticFixture({ unspecifiedInZip: 5 });
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch({ fixture }).fetchImpl });
      await applyFilters(ctx, { zip: "10458" });
      const total = chartTotal(currentChart(ctx));
      const tableSum = [...ctx.document.querySelectorAll("#zip-data-table tbody tr td:last-child")]
        .reduce((s, td) => s + Number(text(td).replace(/,/g, "")), 0);
      const pass = total === 425 && tableSum === 425 && /recorded 425 /.test(insight(ctx)) &&
        /Bronx: 420/.test(insight(ctx)) && /unspecified[^:]*: 5/i.test(insight(ctx));
      return result(pass, `chart=${total}; table=${tableSum}; insight="${insight(ctx)}"`);
    }
  },
  {
    id: "U-ZIP-BOROUGH",
    title: "With a borough selected, 'Unspecified' records are outside the selection",
    finding: "Final-5",
    mustFailOn: [],
    async run(dir) {
      const fixture = syntheticFixture({ unspecifiedInZip: 5 });
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch({ fixture }).fetchImpl });
      await applyFilters(ctx, { borough: "BRONX", zip: "10458" });
      const total = chartTotal(currentChart(ctx));
      return result(total === 420 && /recorded 420 /.test(insight(ctx)), `chart=${total}; insight="${insight(ctx)}"`);
    }
  },
  {
    id: "U-BOROUGH",
    title: "Borough totals exclude 'Unspecified'; the excluded count is disclosed",
    finding: "Final-5",
    mustFailOn: ["7358af8", "phase2"],
    async run(dir) {
      const fixture = syntheticFixture({ unspecified: 7 });
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch({ fixture }).fetchImpl });
      const rows = Object.fromEntries(
        [...ctx.document.querySelectorAll("#borough-data-table tbody tr")].map((tr) => [...tr.children].map(text))
      );
      const note = text($(ctx, "population-note"));
      const bronxOk = rows.Bronx === "7,500"; // 5000 + 2500, no Unspecified added
      const pass = Object.keys(rows).length === 5 && bronxOk && isShown($(ctx, "population-note")) && /\b7\b/.test(note) && /Unspecified/.test(note) &&
        /7 complaints[^.]* are not included/.test(note) && /They are counted in ZIP code results/.test(note);
      return result(pass, `rows=${JSON.stringify(rows)}; note="${note}"`);
    }
  },
  {
    id: "U-BOROUGH-ONE",
    title: "Disclosure note is grammatical for a single 'Unspecified' record",
    finding: "Final-5",
    mustFailOn: ["7358af8", "phase2"],
    async run(dir) {
      const fixture = syntheticFixture({ unspecified: 1 });
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch({ fixture }).fetchImpl });
      const note = text($(ctx, "population-note"));
      const pass = /^1 complaint with the borough recorded as “Unspecified” is not included/.test(note) && /It is counted/.test(note);
      return result(pass, `note="${note}"`);
    }
  },
  {
    id: "U-BOROUGH-NONE",
    title: "No disclosure note when there are no 'Unspecified' records",
    finding: "Final-5",
    mustFailOn: [],
    async run(dir) {
      const fixture = syntheticFixture({ unspecified: 0 });
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch({ fixture }).fetchImpl });
      const note = $(ctx, "population-note");
      return result(!note || !isShown(note), `note shown=${note ? isShown(note) : "absent"}`);
    }
  }
];
