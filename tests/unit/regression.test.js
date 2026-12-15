// Regression suite: every check must PASS against the corrected application.
import { describe, it, expect } from "vitest";
import { CHECKS } from "../support/checks.js";
import { FINAL_CHECKS } from "../support/checks-final.js";
import { RELEASE_CHECKS } from "../support/checks-release.js";
import { MAP_CHECKS } from "../support/checks-map.js";
import { LOCAL_CHECKS } from "../support/checks-local.js";
import { APP_DIR } from "../support/load-app.js";

describe("corrected application (repository root)", () => {
  for (const check of [...CHECKS, ...FINAL_CHECKS, ...RELEASE_CHECKS, ...MAP_CHECKS, ...LOCAL_CHECKS]) {
    it(`${check.id} [${check.finding}] ${check.title}`, async () => {
      const { pass, detail } = await check.run(APP_DIR);
      expect(pass, detail).toBe(true);
    });
  }
});
