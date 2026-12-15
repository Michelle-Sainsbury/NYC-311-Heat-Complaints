// Downloads the official borough boundaries from NYC Open Data into data/, unmodified,
// checks that it contains exactly the five boroughs, and prints its size and SHA-256.
// Usage: npm run update-boundaries   (then follow data/README.md "Updating")
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const SOURCE = "https://data.cityofnewyork.us/api/v3/views/gthc-hcne/query.geojson?accessType=DOWNLOAD";
const TARGET = new URL("../../data/borough-boundaries.geojson", import.meta.url);
const EXPECTED = ["Bronx", "Brooklyn", "Manhattan", "Queens", "Staten Island"];

const response = await fetch(SOURCE);
if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
const bytes = Buffer.from(await response.arrayBuffer());
const names = JSON.parse(bytes.toString("utf8")).features.map((f) => f.properties.boroname).sort();
if (JSON.stringify(names) !== JSON.stringify(EXPECTED)) throw new Error(`Unexpected boroughs: ${names}`);

const previous = createHash("sha256").update(readFileSync(TARGET)).digest("hex");
const next = createHash("sha256").update(bytes).digest("hex");
if (previous === next) {
  console.log(`Unchanged (${bytes.length} bytes, SHA-256 ${next}). Nothing to do.`);
} else {
  writeFileSync(TARGET, bytes);
  console.log(`Updated data/borough-boundaries.geojson: ${bytes.length} bytes, SHA-256 ${next}`);
  console.log("Now update data/README.md and the version in index.html (see data/README.md).");
}
