// Prints the Subresource Integrity hash for each pinned CDN library, computed from the
// identical file in the installed npm package. Use when upgrading a library version:
//   npm install --save-exact chart.js@<version> && npm run sri
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pkgFile } from "../support/paths.js";

for (const [pkg, file] of [["chart.js", "dist/chart.umd.min.js"], ["d3", "dist/d3.min.js"]]) {
  const version = JSON.parse(readFileSync(pkgFile(`${pkg}/package.json`), "utf8")).version;
  const hash = createHash("sha384").update(readFileSync(pkgFile(`${pkg}/${file}`))).digest("base64");
  console.log(`https://cdn.jsdelivr.net/npm/${pkg}@${version}/${file}\n  integrity="sha384-${hash}"`);
}
