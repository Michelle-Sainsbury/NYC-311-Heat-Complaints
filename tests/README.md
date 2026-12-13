# Tests

Test-only tooling for the NYC 311 Heat Complaints site. Nothing in this folder is loaded by the
web page, and the site itself still has no build step and no runtime npm dependencies.

```bash
cd tests
npm ci
npm test                         # unit, regression, negative-control, data, deployment and README tests
npx playwright install chromium  # once
npm run test:e2e -- e2e/app.spec.js   # browser tests: layouts, states, SRI, axe, keyboard
npm run reconcile                # compares the app with live NYC Open Data (needs network)
npm run sri                      # prints SRI hashes after a library upgrade
```

| Suite | What it proves |
|---|---|
| `unit/regression.test.js` | The six audit scenarios and every later check pass on the corrected app (`support/checks.js`, `support/checks-final.js`) |
| `unit/negative-control.test.js` | Each check fails on the earlier version that had the defect: the original commit `7358af8` (`fixtures/baseline-7358af8/`) and/or the reviewed Phase 2 candidate (`fixtures/phase2-candidate/`) |
| `unit/data.test.js` | Every borough, ZIP and complaint-type figure equals totals computed from captured NYC Open Data rows |
| `unit/static.test.js` | CDN libraries are pinned with SRI hashes that match the same npm package version; the README matches the page |
| `unit/deploy.test.js` | `.vercelignore` deploys the page and its files, and nothing from `tests/` or `.github/` (same matcher as the Vercel CLI, `ignore@4.0.6`) |
| `e2e/app.spec.js` | Real-browser layouts (375, 768, 1280 px), loading/error/empty/invalid states, SRI enforcement, axe WCAG 2.2 AA scan, keyboard order |

Fixtures in `fixtures/` are real API responses captured on 2026-12-12 with
`node scripts/capture-fixtures.mjs 2026-12-12`. Edge cases (a given borough leading,
records whose borough is "Unspecified") use `syntheticFixture()` in `support/mock-api.js`.
