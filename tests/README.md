# Tests

Test-only tooling for the NYC 311 Heat Complaints site. Nothing in this folder is loaded by the
web page, and the site itself still has no build step and no runtime npm dependencies.

```bash
cd tests
npm ci
npm test                         # unit, regression, negative-control, data, deployment and README tests
npx playwright install chromium  # once (add firefox webkit for the other engines)
npx playwright test e2e/app.spec.js --project=chromium   # or --project=firefox / webkit
npm run reconcile                # compares the app with live NYC Open Data (needs network)
npm run sri                      # prints SRI hashes after a library upgrade
npm run lighthouse               # Lighthouse reports (desktop + mobile) in lighthouse-results/
npm run update-boundaries        # refresh data/borough-boundaries.geojson from NYC Open Data (see data/README.md)
```

| Suite | What it proves |
|---|---|
| `unit/regression.test.js` | The six audit scenarios and every later check pass on the corrected app (`support/checks.js`, `support/checks-final.js`) |
| `unit/negative-control.test.js` | Each check fails on the earlier version that had the defect: the original commit `7358af8` (`fixtures/baseline-7358af8/`) and/or the reviewed Phase 2 candidate (`fixtures/phase2-candidate/`) |
| `unit/data.test.js` | Every borough, ZIP and complaint-type figure equals totals computed from captured NYC Open Data rows |
| `unit/static.test.js` | CDN libraries are pinned with SRI hashes that match the same npm package version; the README matches the page |
| `unit/deploy.test.js` | `.vercelignore` deploys the page and its files, and nothing from `tests/` or `.github/` (same matcher as the Vercel CLI, `ignore@4.0.6`) |
| `e2e/app.spec.js` | Real-browser layouts (320–1280 px), 44 px touch targets, focus outline, loading/error/empty/invalid states, SRI enforcement, axe scan, keyboard order, 200% zoom, reduced motion, forced colours, share links and CSV download |
| `support/checks-release.js` | Share links, CSV export and unused-code checks (with negative controls) |
| `support/checks-local.js` | Locally hosted boundaries (request path, attribution) and the 60-second complaint-data limit, with negative controls against production |
| `support/checks-map.js` | Map reliability: stalled, timed-out, failed, retried, slow and overlapping map downloads; negative controls against production `3c30962` (`fixtures/production-3c30962/`) |
| `scripts/lighthouse.mjs` | Lighthouse in CI; reports uploaded as a workflow artifact |
| `scripts/og-image.html` | Source used to render `og-image.png` (1200×630) |

Fixtures in `fixtures/` are real API responses captured on 2026-12-12 with
`node scripts/capture-fixtures.mjs 2026-12-12`. The map tests use the site's own `data/borough-boundaries.geojson`. Edge cases (a given borough leading,
records whose borough is "Unspecified") use `syntheticFixture()` in `support/mock-api.js`.

This workspace could not download Playwright's Firefox and WebKit builds (network policy), so those engines run in GitHub Actions (`cross-browser` job).
