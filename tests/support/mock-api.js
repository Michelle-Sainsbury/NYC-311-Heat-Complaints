// Deterministic stand-in for the NYC Open Data (Socrata) API.
// It answers the SoQL shapes the app sends by aggregating real counts that were
// captured from erm2-nwe9 on 2026-12-12 (see scripts/capture-fixtures.mjs).
import { readFileSync } from "node:fs";

const fixtureUrl = new URL("../fixtures/nyc311-2026-12-12.json", import.meta.url);
export const FIXTURE = JSON.parse(readFileSync(fixtureUrl, "utf8"));
// The site's own copy of the official borough boundaries (data/), byte-identical to the
// NYC Open Data download, answers both the old remote URL and the new local path.
export const GEOJSON_TEXT = readFileSync(
  new URL("../../data/borough-boundaries.geojson", import.meta.url),
  "utf8"
);
export const isGeoUrl = (url) => url.includes("gthc-hcne") || url.includes("borough-boundaries.geojson");

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => (typeof body === "string" ? JSON.parse(body) : body),
    text: async () => (typeof body === "string" ? body : JSON.stringify(body))
  };
}

function matchAll(where, field) {
  const re = new RegExp(`${field}\\s*=\\s*'([^']*)'`, "g");
  return [...where.matchAll(re)].map((m) => m[1]);
}

/** Answers one Socrata request URL from the fixture. */
export function answer(url, fixture = FIXTURE) {
  if (isGeoUrl(url)) return response(200, GEOJSON_TEXT);

  const params = new URL(url).searchParams;
  const select = params.get("$select") || "";
  const where = params.get("$where") || "";
  const group = params.get("$group") || "";

  // Socrata rejects SoQL with an unbalanced quote.
  if ((where.match(/'/g) || []).length % 2 !== 0) {
    return response(400, { error: true, message: "Could not parse SoQL query" });
  }

  const [zip] = matchAll(where, "incident_zip");
  const [borough] = matchAll(where, "borough");
  const [descriptor] = matchAll(where, "descriptor_2");

  let rows = zip === undefined ? fixture.citywide : fixture.zips[zip] || [];
  if (borough) rows = rows.filter((r) => r.borough === borough);
  if (descriptor) rows = rows.filter((r) => r.descriptor_2 === descriptor);

  if (/max\(created_date\)/i.test(select)) {
    const alias = (select.match(/max\(created_date\)\s+AS\s+(\w+)/i) || [])[1] || "max_created_date";
    return response(200, rows.length ? [{ [alias]: fixture.latest }] : [{}]);
  }

  const alias = (select.match(/count\(\*\)\s+AS\s+(\w+)/i) || [])[1] || "count";
  const key = group.trim();
  if (!key) {
    return response(200, [{ [alias]: String(rows.reduce((s, r) => s + Number(r.n), 0)) }]);
  }
  const totals = new Map();
  for (const r of rows) totals.set(r[key], (totals.get(r[key]) || 0) + Number(r.n));
  const out = [...totals].map(([k, n]) => ({ [key]: k, [alias]: String(n) }));
  out.sort((a, b) => Number(b[alias]) - Number(a[alias]));
  return response(200, out);
}

/**
 * Builds a fetch() replacement. `mode` controls failures:
 *  "ok" | "http503" | "offline" | "empty"; `hold` delays matching URLs until released.
 */
export function createMockFetch({ mode = "ok", hold = null, fixture = FIXTURE, geo = [] } = {}) {
  const calls = [];
  const held = [];
  const signals = [];
  // `geo`: behaviour for successive borough-GeoJSON requests, e.g. ["stall", "ok"].
  //   "ok" | "stall" (never answers unless aborted) | "fail" | { delay: ms }
  const geoPlan = [...geo];
  const abortable = (signal, executor) =>
    new Promise((resolve, reject) => {
      if (signal) {
        signals.push(signal);
        if (signal.aborted) return reject(new DOMException("Aborted", "AbortError"));
        signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      }
      executor(resolve, reject);
    });
  const fetchImpl = (input, init = {}) => {
    const url = new URL(String(input), "https://nyc-311-heat-complaints.test/").toString();
    calls.push(url);
    const signal = init && init.signal;
    const settle = () => {
      if (mode === "offline" && !isGeoUrl(url)) {
        return Promise.reject(new TypeError("Failed to fetch"));
      }
      if (mode === "http503" && !isGeoUrl(url)) {
        return Promise.resolve(response(503, { error: true }));
      }
      if (mode === "empty" && !isGeoUrl(url)) {
        return Promise.resolve(response(200, []));
      }
      return Promise.resolve(answer(url, fixture));
    };
    if (isGeoUrl(url) && geoPlan.length) {
      const step = geoPlan.shift();
      if (step === "stall") return abortable(signal, () => {});
      if (step === "fail") return Promise.reject(new TypeError("Failed to fetch"));
      if (step && step.delay) {
        return abortable(signal, (resolve) => setTimeout(() => resolve(settle()), step.delay));
      }
    }
    if (hold && hold(url)) {
      return abortable(signal, (resolve, reject) => {
        held.push({ url, release: () => settle().then(resolve, reject) });
      });
    }
    return settle();
  };
  return { fetchImpl, calls, held, signals, setMode: (m) => (mode = m) };
}

/**
 * Synthetic fixture for edge cases. `leader` gets the largest borough total, so the
 * insight names it; `unspecified` adds records whose borough is "Unspecified" citywide
 * and in ZIP 10458 (real ZIP, synthetic counts).
 */
export function syntheticFixture({ leader = "BRONX", unspecified = 0, unspecifiedInZip = 0 } = {}) {
  const boroughs = ["BRONX", "BROOKLYN", "MANHATTAN", "QUEENS", "STATEN ISLAND"];
  const citywide = [];
  boroughs.forEach((b, i) => {
    const base = b === leader ? 5000 : 1000 + i * 100;
    citywide.push({ borough: b, descriptor_2: "NO HEAT", n: String(base) });
    citywide.push({ borough: b, descriptor_2: "NO HOT WATER", n: String(Math.round(base / 2)) });
  });
  if (unspecified) citywide.push({ borough: "Unspecified", descriptor_2: "NO HEAT", n: String(unspecified) });
  const zip = [
    { borough: "BRONX", descriptor_2: "NO HEAT", n: "300" },
    { borough: "BRONX", descriptor_2: "NO HOT WATER", n: "120" }
  ];
  if (unspecifiedInZip) zip.push({ borough: "Unspecified", descriptor_2: "NO HEAT", n: String(unspecifiedInZip) });
  return { capturedAt: "synthetic", periodEnd: "2026-12-12", latest: "2026-12-10T09:00:00.000", citywide, zips: { "10458": zip } };
}
