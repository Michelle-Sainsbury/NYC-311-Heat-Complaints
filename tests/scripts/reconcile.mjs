// Live reconciliation: runs the corrected app against the real NYC Open Data API and
// compares what it displays with independently written queries (different SoQL shape:
// one grouped pull per scope, summed locally). Usage: npm run reconcile
import { loadApp, applyFilters, text, currentChart, chartTotal } from "../support/load-app.js";

const E = "https://data.cityofnewyork.us/resource/erm2-nwe9.json";
const now = new Date();
const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const base = `complaint_type='HEAT/HOT WATER' AND created_date>='${now.getFullYear()}-01-01T00:00:00' AND created_date<='${ymd}T23:59:59.999' AND borough IS NOT NULL`;
const q = async (p) => (await fetch(`${E}?${new URLSearchParams(p)}`)).json();
const fmt = (n) => new Intl.NumberFormat("en-US").format(n);
const FILTERS = { all: null, heat: "NO HEAT", "hot-water": "NO HOT WATER", both: "NO HEAT AND NO HOT WATER" };
const BOROUGHS = ["BRONX", "BROOKLYN", "MANHATTAN", "QUEENS", "STATEN ISLAND"];
const ZIPS = ["10458", "10463", "11208", "10025", "11226"];

const city = await q({ $select: "borough, descriptor_2, count(*) AS n", $where: base, $group: "borough, descriptor_2", $limit: 5000 });
const latest = (await q({ $select: "max(created_date) AS m", $where: base }))[0].m;
const sum = (rows, pred) => rows.filter(pred).reduce((s, r) => s + Number(r.n), 0);
const results = [];
const record = (scope, shown, expected) => results.push({ scope, shown, expected, match: shown === expected });

const app = await loadApp({ fetchImpl: (u) => fetch(u), now: now.getTime() });
// Wait until the app reports it is no longer busy (max 60 s per load).
const settleLive = async () => {
  const card = app.document.querySelector(".status-card");
  for (let i = 0; i < 600; i += 1) {
    await new Promise((r) => setTimeout(r, 100));
    if (card.dataset.loading === "false") return;
  }
  throw new Error("timed out waiting for live data");
};
await settleLive();
record("latest record date", text(app.document.getElementById("data-through")),
  new Date(`${latest.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }));

const unspecifiedLive = sum(city, (r) => r.borough === "Unspecified");
const note = text(app.document.getElementById("population-note"));
record("'Unspecified' records disclosed", (note.match(/^([\d,]+) complaint/) || [])[1] || "none shown", unspecifiedLive ? fmt(unspecifiedLive) : "none shown");

for (const type of Object.keys(FILTERS)) {
  await applyFilters(app, { type });
  await settleLive();
  const rows = Object.fromEntries([...app.document.querySelectorAll("#borough-data-table tbody tr")].map((tr) => [...tr.children].map(text)));
  for (const b of BOROUGHS) {
    const name = b.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
    record(`${name} / ${type}`, rows[name], fmt(sum(city, (r) => r.borough === b && (!FILTERS[type] || r.descriptor_2 === FILTERS[type]))));
  }
}

for (const zip of ZIPS) {
  const zrows = await q({ $select: "borough, descriptor_2, count(*) AS n", $where: `${base} AND incident_zip='${zip}'`, $group: "borough, descriptor_2" });
  for (const type of ["all", "heat"]) {
    await applyFilters(app, { zip, type });
    await settleLive();
    const expected = sum(zrows, (r) => !FILTERS[type] || r.descriptor_2 === FILTERS[type]);
    const insight = text(app.document.querySelector(".insight"));
    const insightTotal = (insight.match(/recorded ([\d,]+) /) || [])[1];
    record(`ZIP ${zip} / ${type} insight`, insightTotal, fmt(expected));
    record(`ZIP ${zip} / ${type} chart sum`, fmt(chartTotal(currentChart(app)) ?? 0), fmt(expected));
  }
}

console.log(`Live reconciliation ${now.toISOString()} (period ${now.getFullYear()}-01-01..${ymd})`);
console.table(results);
const bad = results.filter((r) => !r.match);
console.log(bad.length ? `${bad.length} MISMATCH(ES)` : `All ${results.length} figures match.`);
process.exitCode = bad.length ? 1 : 0;
