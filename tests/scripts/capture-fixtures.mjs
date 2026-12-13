// Captures real NYC Open Data responses used as deterministic test fixtures.
// Population matches the app: complaint_type = 'HEAT/HOT WATER', created_date in the
// requested period, borough IS NOT NULL. Run: node scripts/capture-fixtures.mjs 2026-12-12
import { writeFileSync } from "node:fs";
const day = process.argv[2] || new Date().toISOString().slice(0, 10);
const year = day.slice(0, 4);
const E = "https://data.cityofnewyork.us/resource/erm2-nwe9.json";
const base = `complaint_type = 'HEAT/HOT WATER' AND created_date BETWEEN '${year}-01-01T00:00:00.000' AND '${day}T23:59:59.999' AND borough IS NOT NULL`;
const q = async (p) => { const r = await fetch(`${E}?${new URLSearchParams(p)}`); if (!r.ok) throw new Error(r.status); return r.json(); };
const zips = ["10458", "10463", "11208"];
const out = { capturedAt: new Date().toISOString(), periodEnd: day, citywide: [], zips: {}, latest: null };
out.citywide = await q({ $select: "borough, descriptor_2, count(*) AS n", $where: base, $group: "borough, descriptor_2", $limit: "5000" });
for (const z of zips) out.zips[z] = await q({ $select: "borough, descriptor_2, count(*) AS n", $where: `${base} AND incident_zip = '${z}'`, $group: "borough, descriptor_2" });
out.latest = (await q({ $select: "max(created_date) AS latest", $where: base }))[0].latest;
writeFileSync(new URL("../fixtures/nyc311-2026-12-12.json", import.meta.url), JSON.stringify(out, null, 1));
const geo = await (await fetch("https://data.cityofnewyork.us/api/v3/views/gthc-hcne/query.geojson?accessType=DOWNLOAD")).text();
writeFileSync(new URL("../fixtures/borough-boundaries.geojson", import.meta.url), geo);
console.log("latest", out.latest, "citywide rows", out.citywide.length, "geo bytes", geo.length);
