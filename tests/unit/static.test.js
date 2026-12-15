// Static checks on the shipped HTML: pinned libraries with Subresource Integrity.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pkgFile } from "../support/paths.js";


const html = (dir) => readFileSync(new URL(`${dir}index.html`, import.meta.url), "utf8");
const scripts = (src) =>
  [...src.matchAll(/<script\b[^>]*\bsrc="(https:[^"]+)"[^>]*>/g)].map((m) => ({
    tag: m[0],
    src: m[1],
    integrity: (m[0].match(/integrity="([^"]+)"/) || [])[1]
  }));
const sri = (file) =>
  "sha384-" + createHash("sha384").update(readFileSync(pkgFile(file))).digest("base64");

const EXPECTED = {
  "https://cdn.jsdelivr.net/npm/chart.js@4.6.3/dist/chart.umd.min.js": "chart.js/dist/chart.umd.min.js",
  "https://cdn.jsdelivr.net/npm/d3@7.9.2/dist/d3.min.js": "d3/dist/d3.min.js"
};

describe("P1-7 pinned external libraries", () => {
  const found = scripts(html("../../"));

  it("loads exactly the two pinned CDN files", () => {
    expect(found.map((s) => s.src).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  it("every CDN script carries an integrity hash and crossorigin=anonymous", () => {
    for (const s of found) {
      expect(s.integrity, s.src).toMatch(/^sha384-/);
      expect(s.tag).toMatch(/crossorigin="anonymous"/);
    }
  });

  it("integrity hashes equal the sha384 of the same package version from npm", () => {
    for (const s of found) expect(s.integrity, s.src).toBe(sri(EXPECTED[s.src]));
  });

  it("negative control: the original HTML fails the pinning check", () => {
    const original = scripts(html("../fixtures/baseline-7358af8/"));
    expect(original.some((s) => !s.integrity || !/@\d+\.\d+\.\d+/.test(s.src))).toBe(true);
  });
});

describe("README matches the application", () => {
  const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
  const page = html("../../");

  it("names the correct dataset and links the production site", () => {
    expect(readme).toContain("311 Service Requests from 2020 to Present");
    expect(readme).not.toMatch(/2010 to Present/);
    expect(readme).toContain("https://nyc-311-heat-complaints.vercel.app");
    expect(readme).not.toMatch(/a2wbky8m8/);
  });

  it("documents the library versions the page actually pins", () => {
    for (const [name, version] of [["Chart.js", "4.6.3"], ["D3.js", "7.9.2"]]) {
      expect(readme).toMatch(new RegExp(`${name.replace(".", "\\.")}\\]\\([^)]*\\) ${version.replace(/\./g, "\\.")}`));
    }
    expect(page).toContain("chart.js@4.6.3");
    expect(page).toContain("d3@7.9.2");
  });

  it("documents every complaint-type filter offered on the page", () => {
    const options = [...page.matchAll(/<option value="[^"]+">([^<]+)<\/option>/g)].map((m) => m[1].replace("&amp;", "&"));
    for (const label of options.filter((o) => /Heat|Water/.test(o))) expect(readme, label).toContain(label);
  });

  it("documents the freshness fields shown in the status panel", () => {
    for (const field of ["Requested period", "Latest record available", "Last refreshed", "Showing results for"]) {
      expect(page, field).toContain(field);
      expect(readme, field).toContain(field);
    }
  });
});

describe("README disclosures (approved wording)", () => {
  const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8").replace(/\s+/g, " ");

  it("carries the approved AI-assistance disclosure", () => {
    expect(readme).toContain(
      "Originally developed by Michelle Sainsbury as a Pursuit Level 1 project. December 2026 improvements and regression tests were developed with AI assistance from Anthropic Claude and reviewed with OpenAI ChatGPT (Atlas), under Michelle Sainsbury's direction. Final release approval and human verification remain the responsibility of the project owner."
    );
    expect(readme).toContain("The application itself uses no AI. Complaint figures are derived from NYC Open Data queries.");
  });

  it("does not claim WCAG conformance beyond the automated checks performed", () => {
    expect(readme).not.toMatch(/meets WCAG|WCAG[- ]compliant|fully accessible/i);
    expect(readme).toMatch(/not certified as WCAG-conformant/);
    expect(readme).toMatch(/axe-core/);
  });
});

describe("P3-1 page metadata and social preview", () => {
  const page = html("../../");
  const meta = (attr, name) => (page.match(new RegExp(`<meta\\s+${attr}="${name}"\\s+content="([^"]+)"`)) || [])[1];

  it("has a meta description and an SVG favicon that exists", () => {
    expect(page).toMatch(/<meta\s+name="description"\s+content="Live NYC 311 heat and hot water complaints/);
    expect(page).toContain('<link rel="icon" href="favicon.svg" type="image/svg+xml">');
    expect(readFileSync(new URL("../../favicon.svg", import.meta.url), "utf8")).toMatch(/^<svg[\s\S]*<\/svg>\s*$/);
  });

  it("has Open Graph tags pointing at a 1200x630 PNG in the repository", () => {
    expect(meta("property", "og:image")).toBe("https://nyc-311-heat-complaints.vercel.app/og-image.png");
    expect(meta("property", "og:title")).toBe("NYC 311 Heat & Hot Water Complaints");
    expect(meta("name", "twitter:card")).toBe("summary_large_image");
    const png = readFileSync(new URL("../../og-image.png", import.meta.url));
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(png.length).toBeLessThan(300 * 1024);
  });
});

describe("CI workflow", () => {
  const wf = readFileSync(new URL("../../.github/workflows/tests.yml", import.meta.url), "utf8");
  it("runs once per pull-request update: push only on main, plus concurrency cancellation", () => {
    expect(wf).toMatch(/push:\s*\n\s*branches:\s*\[main\]/);
    expect(wf).toMatch(/pull_request:/);
    expect(wf).toMatch(/cancel-in-progress:\s*true/);
  });
});

describe("Locally hosted borough boundaries (data/)", () => {
  const file = readFileSync(new URL("../../data/borough-boundaries.geojson", import.meta.url));
  const readme = readFileSync(new URL("../../data/README.md", import.meta.url), "utf8");

  it("is the unmodified official file recorded in data/README.md (SHA-256 and size)", () => {
    const sha = createHash("sha256").update(file).digest("hex");
    expect(readme).toContain(sha);
    expect(readme).toContain(file.length.toLocaleString("en-US"));
  });

  it("contains exactly the five boroughs with the properties the map uses", () => {
    const geo = JSON.parse(file.toString("utf8"));
    expect(geo.type).toBe("FeatureCollection");
    expect(geo.features.map((f) => f.properties.boroname).sort()).toEqual(["Bronx", "Brooklyn", "Manhattan", "Queens", "Staten Island"]);
    for (const f of geo.features) expect(["Polygon", "MultiPolygon"]).toContain(f.geometry.type);
  });

  it("is referenced by the app and attributed in the page footer", () => {
    const script = readFileSync(new URL("../../script.js", import.meta.url), "utf8");
    expect(script).toContain('const BOROUGH_GEOJSON_URL = "data/borough-boundaries.geojson";');
    expect(html("../../")).toContain("Borough boundaries: NYC Department of City Planning, version 26c, via NYC Open Data.");
  });
});
