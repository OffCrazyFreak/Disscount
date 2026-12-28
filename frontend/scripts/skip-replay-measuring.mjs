// Session Replay measured every hidden picture a list added, which held a slow phone up for a second, and has no setting for it.
// Pictures on the page at the start are still measured; later ones take the size their own markup names.
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

import { patchPackageFile } from "./lib/patch-package-file.mjs";

// pnpm lets a package be found only from the one that depends on it.
const replay = [
  "@sentry/nextjs",
  "@sentry/react",
  "@sentry/browser",
  "@sentry/replay",
].reduce(
  (from, name) => createRequire(from).resolve(name),
  import.meta.filename,
);

patchPackageFile({
  file: join(dirname(replay), "..", "esm", "index.js"),
  from: "const { width, height } = n.getBoundingClientRect();",
  to: 'const { width, height } = newlyAddedElement ? { width: Number(n.getAttribute("width")) || 0, height: Number(n.getAttribute("height")) || 0 } : n.getBoundingClientRect();',
  done: "Session Replay does not measure what a page adds",
  onMissing:
    "Find where it measures blocked elements and update scripts/skip-replay-measuring.mjs.",
});
