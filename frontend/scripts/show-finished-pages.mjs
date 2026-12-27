// React hides finished content past 12.8 KB behind its loading fallback until scripts run, and Next has no setting for it yet.
// Drop this script once https://github.com/vercel/next.js/pull/103075 ships.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const RENDERER =
  "next/dist/compiled/next-server/app-page-turbo.runtime.prod.js";
const REACT_LIMIT = "this.progressiveChunkSize=void 0===n?12800:n";
const OUR_LIMIT = "this.progressiveChunkSize=void 0===n?1048576:n";

const file = createRequire(import.meta.url).resolve(RENDERER);
const source = readFileSync(file, "utf8");

if (source.includes(OUR_LIMIT)) {
  console.log("Finished pages already show at once");
  process.exit(0);
}

if (source.split(REACT_LIMIT).length !== 2) {
  console.error(
    `${RENDERER} changed. Find progressiveChunkSize in it and update scripts/show-finished-pages.mjs.`,
  );
  process.exit(1);
}

// Swapped in whole, because pnpm hard links the file to a store that every checkout shares.
const replacement = `${file}.new`;
writeFileSync(replacement, source.replace(REACT_LIMIT, OUR_LIMIT));
renameSync(replacement, file);

console.log("Finished pages now show at once");
