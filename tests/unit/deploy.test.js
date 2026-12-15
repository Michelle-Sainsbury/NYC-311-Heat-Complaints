// Final correction 2: .vercelignore keeps development files off the public site
// without excluding anything the page needs. Uses ignore@4.0.6, the same matcher
// @vercel/client uses to apply .vercelignore.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import ignore from "ignore";

const ROOT = new URL("../../", import.meta.url);
const rules = readFileSync(new URL(".vercelignore", ROOT), "utf8");
const matcher = ignore().add(rules);
const repoFiles = execSync("git ls-files --cached --others --exclude-standard", { cwd: ROOT })
  .toString().trim().split("\n").filter(Boolean);
const deployed = repoFiles.filter((f) => !matcher.ignores(f));

// Every local file the page references (stylesheet, script) must be deployed.
const html = readFileSync(new URL("index.html", ROOT), "utf8");
const referenced = [...html.matchAll(/(?:href|src)="(?!https?:|#|mailto:)([^"]+)"/g)].map((m) => m[1]);

describe(".vercelignore", () => {
  it("deploys index.html and every local file it references", () => {
    expect(referenced.sort()).toEqual(["favicon.svg", "script.js", "style.css"]);
    for (const f of ["index.html", ...referenced]) expect(deployed, f).toContain(f);
  });

  it("excludes tests, fixtures and CI configuration", () => {
    const leaked = deployed.filter((f) => f.startsWith("tests/") || f.startsWith(".github/"));
    expect(leaked).toEqual([]);
    expect(repoFiles.some((f) => f.startsWith("tests/fixtures/"))).toBe(true); // the rule had something to exclude
  });

  it("deploys only the expected files", () => {
    expect(deployed.sort()).toEqual([
      ".vercelignore", "README.md", "data/README.md", "data/borough-boundaries.geojson",
      "favicon.svg", "index.html", "og-image.png", "script.js", "style.css"
    ]);
  });

  it("negative control: without .vercelignore, test files would be deployed", () => {
    expect(repoFiles.filter((f) => f.startsWith("tests/")).length).toBeGreaterThan(0);
  });
});
