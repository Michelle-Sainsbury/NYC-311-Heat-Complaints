// Runs Lighthouse (accessibility, best practices, SEO, performance) against the site
// served locally, with live NYC Open Data, in desktop and mobile modes.
// Writes HTML/JSON reports to lighthouse-results/ and prints a score table.
// Lighthouse scores are indicative: an accessibility score of 100 does not mean WCAG conformance.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { launch } from "chrome-launcher";
import lighthouse from "lighthouse";

const OUT = new URL("../lighthouse-results/", import.meta.url);
mkdirSync(OUT, { recursive: true });
const server = spawn("node", ["scripts/serve.mjs", "..", "4180"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));

const chrome = await launch({
  chromePath: process.env.CHROME_PATH,
  chromeFlags: ["--headless=new", "--no-sandbox", "--disable-gpu"]
});
const rows = [];
try {
  for (const formFactor of ["desktop", "mobile"]) {
    const config = formFactor === "desktop"
      ? { extends: "lighthouse:default", settings: { formFactor: "desktop", screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false }, throttlingMethod: "provided" } }
      : { extends: "lighthouse:default", settings: { throttlingMethod: "provided" } };
    const result = await lighthouse("http://127.0.0.1:4180/", {
      port: chrome.port,
      output: ["html", "json"],
      onlyCategories: ["accessibility", "best-practices", "seo", "performance"],
      maxWaitForLoad: 60000
    }, config);
    const [html, json] = result.report;
    const { writeFileSync } = await import("node:fs");
    writeFileSync(new URL(`lighthouse-${formFactor}.html`, OUT), html);
    writeFileSync(new URL(`lighthouse-${formFactor}.json`, OUT), json);
    const c = result.lhr.categories;
    const failed = Object.values(result.lhr.audits)
      .filter((a) => a.score !== null && a.score < 1 && a.scoreDisplayMode === "binary")
      .map((a) => a.id);
    rows.push({
      formFactor,
      accessibility: Math.round(c.accessibility.score * 100),
      "best-practices": Math.round(c["best-practices"].score * 100),
      seo: Math.round(c.seo.score * 100),
      performance: Math.round(c.performance.score * 100),
      "failed binary audits": failed.join(", ") || "none"
    });
  }
} finally {
  await chrome.kill();
  server.kill();
}
console.table(rows);
