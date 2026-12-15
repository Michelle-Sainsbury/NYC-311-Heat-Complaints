# NYC 311 Heat & Hot Water Complaints

An interactive NYC housing-data application that uses live NYC 311 service-request data to explore heat and hot water complaint patterns across New York City.

**Live application:** https://nyc-311-heat-complaints.vercel.app

## Project Overview

The app shows a live, year-to-date view of heat and hot water complaints reported through NYC 311. You can explore complaints at two geographic levels:

- **Borough level:** complaint totals on a map of the five boroughs, with a data table
- **ZIP code level:** a complaint-category breakdown chart, with a data table

Data is requested from the NYC Open Data API when the page loads, when filters are applied, and when **Refresh Live Data** is selected. Nothing is stored or cached between visits.

## Key Features

- Live NYC 311 data, calendar year to date
- Map of all five boroughs, with the selected borough highlighted
- ZIP code analysis, including ZIP codes whose complaints are recorded in more than one borough
- Complaint-type filters: All Heat & Hot Water, Heat Only, Hot Water Only, No Heat & No Hot Water
- A Key Insight sentence written from the live results
- A data-status panel showing the requested period, the latest record available, the last refresh time, and the selection the figures belong to
- Data tables for the map and the chart, so every figure is available as text
- **Download CSV** of the figures on screen, with the selection, period and source on every row
- **Copy link** to share the current filters. The page address also updates, for example `?zip=10463&type=heat`
- Clear loading, empty-result, invalid-input and error messages
- Responsive dark-theme interface with touch-friendly controls on phones

## How to Use

1. Select a borough to see its total on the map, or enter a 5-digit ZIP code for a local breakdown.
2. Choose a complaint type.
3. Select **Apply Filters**, or press Enter in the ZIP code field.

**Sharing and exporting.** **Copy link** copies an address that opens the page with the same filters. Links use `borough` (for example `BRONX`), `zip` (5 digits) and `type` (`heat`, `hot-water` or `both`). Settings in a link that aren't valid are ignored, and the status line says so. **Download CSV** saves the figures currently shown: borough totals, or a ZIP total and its categories. Each row records the filters, the requested period, the latest record available, when the data was retrieved, and the source.

The **Showing results for** field always names the selection the figures belong to. If an entry can't be applied (for example, a ZIP code that isn't 5 digits), the earlier results are marked **Not updated** and the map or chart is dimmed. The status line then says they are still for the last applied selection.

## Intended Audience

- Tenants
- Housing advocates
- Attorneys
- Landlords and property managers
- Funders
- Policymakers
- Contractors and service businesses
- Other housing and community-development professionals

Complaint patterns can help users see where heat and hot water problems are concentrated and where further investigation, advocacy, resources, repair, or maintenance may be warranted.

## Data Source

NYC Open Data, **311 Service Requests from 2020 to Present**. Dataset ID: [`erm2-nwe9`](https://data.cityofnewyork.us/Social-Services/311-Service-Requests-from-2020-to-Present/erm2-nwe9).

Borough outlines: NYC Department of City Planning, **Borough Boundaries**, version 26c, via NYC Open Data. Dataset ID: [`gthc-hcne`](https://data.cityofnewyork.us/City-Government/Borough-Boundaries/gthc-hcne). The original full-resolution file is served from this site, unmodified ([`data/`](data/README.md) records its source, checksum and update steps). Complaint figures are always requested live from NYC Open Data.

## Data Methodology

**Population.** Every figure counts 311 service requests that meet all three conditions:

- `complaint_type = 'HEAT/HOT WATER'`
- `created_date` between January 1 of the current year and the end of today. "Today" is the visitor's date in their browser.
- `borough` has a value (`borough IS NOT NULL`)

All counts are computed by the NYC Open Data API (`count(*)` grouped by borough or category). The app does not download individual records.

**Complaint types.** The type filter uses the dataset's `descriptor_2` field:

| Filter | `descriptor_2` value |
|---|---|
| Heat Only | `NO HEAT` |
| Hot Water Only | `NO HOT WATER` |
| No Heat & No Hot Water | `NO HEAT AND NO HOT WATER` |
| All Heat & Hot Water | All of the above, plus `HEAT ON IN SUMMER` |

The ZIP breakdown names each category. **Heat On in Summer** appears only when such records exist. A **Category not recorded** bar appears only if some records have no category.

**Borough totals and the "Unspecified" borough.** Some records have their borough recorded as `Unspecified`. These cannot be placed in a borough, so they are left out of the five borough totals and the map. When they occur, a note under the map gives their number. At the time of writing, 1 such record existed citywide for 2026, and it had no ZIP code.

**ZIP code totals.** A ZIP total counts every record with that ZIP in the population above. That includes records filed under more than one borough. For example, ZIP 10463 includes Marble Hill, which is recorded under Manhattan. It also includes records whose borough is `Unspecified`, because the ZIP still locates them. The Key Insight lists the split, for example *"4,044 (Bronx: 3,635; Manhattan: 409)"*. The ZIP total, the chart bars and the table always add up to the same number. If a borough is also selected, only that borough's records are counted.

**Why borough and ZIP totals can differ.** Adding up ZIP totals will not exactly match the borough totals. ZIP totals include `Unspecified`-borough records. Borough totals include records with no ZIP code: 15 citywide for 2026 at the time of writing.

## Freshness Indicators

The data-status panel separates three dates and times:

- **Requested period:** January 1 through today
- **Latest record available:** the newest `created_date` NYC Open Data has published for the current selection. Heat and hot water records can arrive in the dataset days or weeks after other 311 complaint types. When the latest record is earlier than today, the Key Insight says so.
- **Last refreshed:** when this page last loaded data successfully

## Limitations

- **Complaints are not verified conditions.** A 311 complaint is a report, not an inspection finding. One building outage can produce many complaints.
- **Raw counts.** Totals are not adjusted for population or number of housing units. A higher count does not by itself mean a higher rate.
- **Calendar-year reporting.** The heating season runs from October to May, but totals reset on January 1. Early in the year, figures cover only a few weeks.
- **Publication lag.** Recent days may be missing until NYC Open Data publishes them (see Freshness Indicators).
- **Visitor's date.** The period ends on the visitor's local date, which can differ from New York's near midnight.
- **Live service.** If NYC Open Data is slow or unavailable, the page shows an error and no figures until data loads.
- **Borough map.** The official boundary file (3.2 MB uncompressed) is served from this site, separately from the complaint figures. The figures, filters, table, CSV and share links never wait for the map. If the map hasn't arrived within 60 seconds, the download is cancelled and a message with a **Retry map** button appears; **Refresh Live Data** also retries it.
- **Slow responses.** If NYC Open Data has not returned the complaint figures within 60 seconds, the request is cancelled and the page says so. **Refresh Live Data** tries again.

## Privacy

The page sets no cookies and uses no analytics or tracking. To load the libraries and the data, your browser contacts jsDelivr (cdn.jsdelivr.net) and NYC Open Data (data.cityofnewyork.us). Like any website, these services receive your IP address and browser details. Filter choices are kept only in the page address; nothing is stored on a server.

## Accessibility

The December 2026 changes added these accessibility features:

- Every figure on the map and chart is also available in a captioned data table.
- The map and chart have text descriptions that list their figures.
- All controls can be used with the keyboard, and Enter applies the filters. Keyboard focus is shown by a 3 px blue outline in every browser.
- On phones, filter labels sit above full-width controls at least 44 px tall, and the ZIP field uses 16 px text so iPhone Safari does not zoom in.
- Loading and completion are announced once through a single status message. Errors are announced once as an alert. Invalid ZIP input is described on the field itself.

**What has been checked, and what has not.** An automated axe-core scan (WCAG 2.0, 2.1 and 2.2 Level A and AA rules) reported no violations in the borough map view and the ZIP chart view. Automated browser tests in Chromium, Firefox and WebKit check keyboard tab order, Enter-to-apply, the focus outline, 44 px controls on phones, reflow at 320 px, 200% zoom, reduced motion and, in Chromium and Firefox, forced-colours (high-contrast) mode. Lighthouse runs in CI. Text contrast was measured for the page's main text and all new or changed text. Automated tools catch only some accessibility problems. The app has **not** had a manual audit, testing with screen readers such as VoiceOver or NVDA, or testing on Safari, Firefox or physical mobile devices. It is not certified as WCAG-conformant.

## Testing

Automated tests live in [`tests/`](tests/README.md) and never ship with the site. The website itself has no build step and no npm runtime dependencies.

```bash
cd tests
npm ci
npm test                               # unit, regression, negative-control, data and deployment tests
npx playwright install chromium        # once
npm run test:e2e -- e2e/app.spec.js    # browser tests: layouts, states, SRI, accessibility, keyboard
npm run reconcile                      # compares the app with live NYC Open Data (needs network)
npm run lighthouse                     # Lighthouse reports in lighthouse-results/ (needs network)
```

- **Regression and negative-control tests** run the shipped `index.html`, `style.css` and `script.js` against real API responses captured on 2026-12-12, plus synthetic records for edge cases. Each check must pass on the current code and fail on the earlier version that had the defect.
- **Data tests** compare every borough, ZIP and complaint-type figure with totals computed directly from the source rows.
- **Browser tests** check mobile (375 px), tablet (768 px) and desktop (1280 px) layouts, loading and error states, library integrity, an automated axe scan (WCAG 2.2 A/AA rules), keyboard order and focus, share links and CSV download. They run in Chromium, Firefox and WebKit (Safari's engine). WebKit on Linux is close to Safari but is not Safari on a Mac or iPhone.
- **Lighthouse** (accessibility, best practices, SEO, performance) runs in CI against the site with live data. Scores are indicative, not a conformance claim.
- **GitHub Actions** runs everything once per pull-request update, and again on `main` after a merge.

## Technologies

- HTML, CSS, JavaScript (no framework, no build step)
- [Chart.js](https://www.chartjs.org/) 4.6.3 and [D3.js](https://d3js.org/) 7.9.2, loaded from jsDelivr. Both are pinned to exact versions with Subresource Integrity hashes.
- NYC Open Data (Socrata) API
- GeoJSON
- Tests: Vitest, jsdom, Playwright, axe-core

## Project Files

- `index.html`: page structure and user interface
- `style.css`: page styling and dark-theme presentation
- `script.js`: API requests, filtering, map and chart rendering, status and error handling
- `tests/`: automated tests and fixtures (not deployed)
- `.github/workflows/tests.yml`: continuous integration (not deployed)
- `data/borough-boundaries.geojson`: official borough boundaries (DCP version 26c, unmodified); see `data/README.md`
- `favicon.svg`, `og-image.png`: browser icon and social-preview image (the image shows no figures, so it never goes out of date)
- `.vercelignore`: keeps tests, CI files and `.mailmap` off the public site
- `.mailmap`: shows one author name in Git history tools (history itself is unchanged)

## Development and Verification

Originally developed by Michelle Sainsbury as a Pursuit Level 1 project. December 2026 improvements and regression tests were developed with AI assistance from Anthropic Claude and reviewed with OpenAI ChatGPT (Atlas), under Michelle Sainsbury's direction. Final release approval and human verification remain the responsibility of the project owner.

The application itself uses no AI. Complaint figures are derived from NYC Open Data queries.

## Project Purpose

Created as part of the Pursuit Native AI Builder Program's data-driven product work.

The project shows how public data can be turned into an interactive tool that supports housing analysis, local investigation, advocacy, program planning, and service-delivery decisions.
