// Session Replay measured every hidden picture a list added, which held a slow phone up for a second, and has no setting for it.
// Pictures on the page at the start are still measured; later ones take their markup's width and height, or 0 by 0.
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

const measure = "const { width, height } = n.getBoundingClientRect();";
const measureAtStart =
  'const { width, height } = newlyAddedElement ? { width: Number(n.getAttribute("width")) || 0, height: Number(n.getAttribute("height")) || 0 } : n.getBoundingClientRect();';

// The lines before it use the same flag, so an update that renames it stops the build too.
const before = `	if (!newlyAddedElement) {
		if (n.scrollLeft) attributes.rr_scrollLeft = n.scrollLeft;
		if (n.scrollTop) attributes.rr_scrollTop = n.scrollTop;
	}
	if (needBlock) {
		`;

patchPackageFile({
  file: join(dirname(replay), "..", "esm", "index.js"),
  from: before + measure,
  to: before + measureAtStart,
  done: "Session Replay does not measure what a page adds",
  onMissing:
    "Find where it measures blocked elements and update scripts/skip-replay-measuring.mjs.",
});
