// Negative controls: each check must FAIL on the earlier version(s) where its defect
// existed — the original commit 7358af8, the Phase 2 candidate Atlas reviewed, and/or
// the production code at 3c30962 (map-reliability incident) —
// proving the suite detects the defect rather than passing vacuously.
import { describe, it, expect } from "vitest";
import { CHECKS } from "../support/checks.js";
import { FINAL_CHECKS } from "../support/checks-final.js";
import { RELEASE_CHECKS } from "../support/checks-release.js";
import { MAP_CHECKS } from "../support/checks-map.js";
import { LOCAL_CHECKS } from "../support/checks-local.js";
import { BASELINE_DIR, PHASE2_DIR, PRODUCTION_DIR } from "../support/load-app.js";

const VERSIONS = { "7358af8": BASELINE_DIR, phase2: PHASE2_DIR, production: PRODUCTION_DIR };
const all = [
  ...CHECKS.map((c) => ({ ...c, mustFailOn: c.mustFailOn || ["7358af8"] })),
  ...FINAL_CHECKS,
  ...RELEASE_CHECKS,
  ...MAP_CHECKS,
  ...LOCAL_CHECKS
];

for (const [version, dir] of Object.entries(VERSIONS)) {
  describe(`negative control: ${version}`, () => {
    for (const check of all.filter((c) => c.mustFailOn.includes(version))) {
      it(`${check.id} detects the defect present in ${version} [${check.finding}]`, async () => {
        const { pass, detail } = await check.run(dir);
        expect(pass, `expected ${version} to fail, but it passed: ${detail}`).toBe(false);
      });
    }
  });
}
