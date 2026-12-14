// Prints each check's result and detail for a version: app | baseline | phase2
import { CHECKS } from "../support/checks.js";
import { FINAL_CHECKS } from "../support/checks-final.js";
import { RELEASE_CHECKS } from "../support/checks-release.js";
import { APP_DIR, BASELINE_DIR, PHASE2_DIR } from "../support/load-app.js";
const dir = { baseline: BASELINE_DIR, phase2: PHASE2_DIR }[process.argv[2]] || APP_DIR;
for (const c of [...CHECKS, ...FINAL_CHECKS, ...RELEASE_CHECKS]) {
  const { pass, detail } = await c.run(dir);
  console.log(`${pass ? "PASS" : "FAIL"}  ${c.id.padEnd(16)} ${c.finding.padEnd(18)} ${detail}`);
}
