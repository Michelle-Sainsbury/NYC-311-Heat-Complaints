// Checks for the second PR #2 round (owner approval 2026-12-15):
// the official borough boundaries are served from the site itself, and complaint-data
// requests are limited to 60 seconds with recovery through Refresh Live Data.
import { readFileSync } from "node:fs";
import { loadApp, settle, isShown, text } from "./load-app.js";
import { createMockFetch, isGeoUrl } from "./mock-api.js";

const result = (pass, detail) => ({ pass: Boolean(pass), detail });
const $ = (ctx, id) => ctx.document.getElementById(id);
const insight = (ctx) => text(ctx.document.querySelector(".insight"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const config = (cfg) => (w) => { w.NYC311_CONFIG = cfg; };

export const LOCAL_CHECKS = [
  {
    id: "G-LOCAL",
    title: "The map loads the site's own boundary file; complaint figures still come from NYC Open Data",
    finding: "PR #2 round 2",
    mustFailOn: ["production"],
    async run(dir) {
      const mock = createMockFetch();
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl });
      const geo = mock.calls.filter(isGeoUrl);
      const data = mock.calls.filter((u) => u.startsWith("https://data.cityofnewyork.us/resource/erm2-nwe9.json"));
      const pass = geo.length === 1 && geo[0] === "https://nyc-311-heat-complaints.test/data/borough-boundaries.geojson" &&
        !mock.calls.some((u) => u.includes("gthc-hcne")) && data.length >= 2 &&
        ctx.document.querySelectorAll("#borough-map path").length === 5 && /93,289/.test(insight(ctx));
      return result(pass, `map request=${geo.join(", ")}; complaint-data requests=${data.length}; paths=${ctx.document.querySelectorAll("#borough-map path").length}`);
    }
  },
  {
    id: "G-ATTRIBUTION",
    title: "The page credits the NYC Department of City Planning boundaries and their version",
    finding: "PR #2 round 2",
    mustFailOn: ["production"],
    async run(dir) {
      const ctx = await loadApp({ dir, fetchImpl: createMockFetch().fetchImpl });
      const note = text(ctx.document.querySelector(".source-note"));
      const pass = /NYC Department of City Planning/.test(note) && /26c/.test(note) && /311 Service Requests from 2020 to Present/.test(note);
      return result(pass, `source note="${note}"`);
    }
  },
  {
    id: "D-TIMEOUT",
    title: "Complaint data that never arrives times out: clear alert, no figures, Refresh enabled",
    finding: "PR #2 round 2",
    mustFailOn: ["production"],
    async run(dir) {
      const mock = createMockFetch({ hold: (u) => !isGeoUrl(u) });
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl, before: config({ dataTimeoutMs: 200 }) });
      await wait(400);
      await settle();
      const alert = text($(ctx, "error-message"));
      const aborted = mock.signals.filter((s) => s.aborted).length;
      const pass = /did not respond within/i.test(alert) && /Refresh Live Data/.test(alert) && isShown($(ctx, "error-message")) &&
        ctx.document.querySelector(".status-card").dataset.loading === "false" && !$(ctx, "refresh-button").disabled &&
        !/\d{1,3},\d{3}/.test(insight(ctx)) && aborted >= 2;
      return result(pass, `alert="${alert}"; requests aborted=${aborted}; refresh enabled=${!$(ctx, "refresh-button").disabled}; insight="${insight(ctx)}"`);
    }
  },
  {
    id: "D-RECOVER",
    title: "After a data timeout, Refresh Live Data loads the figures and clears the alert",
    finding: "PR #2 round 2",
    mustFailOn: ["production"],
    async run(dir) {
      let stall = true;
      const mock = createMockFetch({ hold: (u) => stall && !isGeoUrl(u) });
      const ctx = await loadApp({ dir, fetchImpl: mock.fetchImpl, before: config({ dataTimeoutMs: 200 }) });
      await wait(400);
      await settle();
      const timedOut = /did not respond within/i.test(text($(ctx, "error-message")));
      stall = false;
      $(ctx, "refresh-button").click();
      await settle();
      const pass = timedOut && /93,289/.test(insight(ctx)) && !isShown($(ctx, "error-message")) &&
        ctx.document.querySelectorAll("#borough-data-table tbody tr").length === 5;
      return result(pass, `timed out first=${timedOut}; insight after Refresh="${insight(ctx).slice(0, 60)}"`);
    }
  },
  {
    id: "D-SLOW-OK",
    title: "Slow complaint data inside the limit still loads normally (no premature timeout)",
    finding: "PR #2 round 2",
    mustFailOn: [],
    async run(dir) {
      let release;
      const gate = new Promise((r) => (release = r));
      const mock = createMockFetch();
      const fetchImpl = async (u, init) => { if (!isGeoUrl(String(u))) await gate; return mock.fetchImpl(u, init); };
      const ctxPromise = loadApp({ dir, fetchImpl, before: config({ dataTimeoutMs: 2000 }) });
      await wait(300);
      release();
      const ctx = await ctxPromise;
      await settle();
      const pass = /93,289/.test(insight(ctx)) && !isShown($(ctx, "error-message"));
      return result(pass, `insight="${insight(ctx).slice(0, 60)}"`);
    }
  },
  {
    id: "D-DEFAULT-60S",
    title: "The production default for complaint data is 60 seconds and for the map 20 seconds",
    finding: "PR #2 round 2",
    mustFailOn: ["production"],
    async run(dir) {
      // Top-level constants are not reachable from outside the script, so read the shipped source.
      const src = readFileSync(new URL("script.js", dir), "utf8");
      const grab = (name) => {
        const m = src.match(new RegExp(`const ${name} =[\\s\\S]*?:\\s*(\\d+);`));
        return m ? Number(m[1]) : null;
      };
      const values = [grab("DATA_TIMEOUT_MS"), grab("MAP_TIMEOUT_MS")];
      return result(values[0] === 60000 && values[1] === 20000, `data=${values[0]} ms; map=${values[1]} ms`);
    }
  }
];
