# Borough boundaries

`borough-boundaries.geojson` is the official NYC borough boundary file, served from this
site so the map does not depend on a second live request to NYC Open Data. It is the
**original, full-resolution file, unmodified**. It has not been simplified, reprojected,
redrawn or edited.

| | |
|---|---|
| Dataset | Borough Boundaries (`gthc-hcne`), water areas excluded |
| Publisher | NYC Department of City Planning (DCP), via NYC Open Data |
| Source version | 26c (DCP "BYTES of the BIG APPLE" release), records updated 2026-11-02 |
| Downloaded | 2026-12-15 from `https://data.cityofnewyork.us/api/v3/views/gthc-hcne/query.geojson?accessType=DOWNLOAD` |
| Size | 3,167,508 bytes (5 features: Bronx, Brooklyn, Manhattan, Queens, Staten Island) |
| SHA-256 | `9677a5c0e497105e4375e7253d157a9027134514ac92bcfca207e4c55631519b` |
| Terms | NYC Open Data: no restrictions on use, subject to the NYC.gov Terms of Use; provided without warranty |
| Dataset page | https://data.cityofnewyork.us/City-Government/Borough-Boundaries/gthc-hcne |
| DCP page | https://www.nyc.gov/content/planning/pages/resources/datasets/borough-boundaries |

**Attribution** (shown in the page footer): "Borough boundaries: NYC Department of City
Planning, version 26c, via NYC Open Data."

The complaint figures are **not** stored here. They are still requested live from NYC Open
Data (`erm2-nwe9`) on every load.

## Updating

DCP marks the dataset as updated quarterly, but borough boundaries rarely change. To check
for and apply a new release:

```bash
cd tests
npm run update-boundaries          # downloads, checks 5 boroughs, prints the new SHA-256
```

If the file changed:

1. Update the version, date, size and SHA-256 in the table above.
2. Update the version in the footer source note in `index.html`.
3. Run `npm test`. The data tests check the file against the SHA-256 in this README.
4. Open a pull request and compare the map on the Vercel preview.
