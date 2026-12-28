// React hides finished content past 12.8 KB behind its loading fallback until scripts run, and Next has no setting for it yet.
// Drop this script once https://github.com/vercel/next.js/pull/103075 ships.
import { createRequire } from "node:module";

import { patchPackageFile } from "./lib/patch-package-file.mjs";

patchPackageFile({
  file: createRequire(import.meta.url).resolve(
    "next/dist/compiled/next-server/app-page-turbo.runtime.prod.js",
  ),
  from: "this.progressiveChunkSize=void 0===n?12800:n",
  to: "this.progressiveChunkSize=void 0===n?1048576:n",
  done: "Finished pages show at once",
  onMissing:
    "Find progressiveChunkSize in it and update scripts/show-finished-pages.mjs.",
});
