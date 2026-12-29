// Runs after `next build` (see the build script), because it precaches what the build emitted.
import { randomUUID } from "node:crypto";
import { serwist } from "@serwist/next/config";
import { ZXING_WASM_VERSION } from "barcode-detector/ponyfill";

export default await serwist(
  {
    swSrc: "src/app/sw.ts",
    swDest: "public/sw.js",
    // Only build output: precaching public/ would download 7 MB of images on install.
    globPatterns: [".next/static/**/*.{js,mjs,css,woff2,ttf,json,webmanifest}"],
    // Turbopack also emits MapLibre's dev builds and the library as files of its own; the map loads only the worker.
    globIgnores: [
      // The same files again, compressed; the server sends them under the normal addresses.
      ".next/static/br/**",
      ".next/static/media/*-dev.*",
      ".next/static/media/maplibre-gl.*",
      ".next/static/media/maplibre-gl-shared.*",
    ],
    esbuildOptions: {
      // The same id next.config.ts gives the pages' files.
      define: {
        __DEPLOYMENT_ID__: JSON.stringify(process.env.GIT_SHA ?? ""),
      },
    },
    // One copy serves everyone on the device, so only pages known to hold no account data go in.
    precachePrerendered: false,
    // The offline pages are stored by the worker itself, only in the languages this device uses (stored-pages.ts).
    additionalPrecacheEntries: [
      // A fresh revision per build renames the stored pages' cache, so each build stores pages that match its chunks.
      { url: "/manifest.webmanifest", revision: randomUUID() },
      // Where scripts/copy-zxing-wasm.mjs puts it; the version in the path means a deploy never downloads it again.
      { url: `/zxing/${ZXING_WASM_VERSION}/zxing_reader.wasm`, revision: null },
    ],
  },
  // Only these fields are read; loading next.config.ts again would rerun Sentry's wrapper.
  { distDir: ".next", basePath: "", assetPrefix: "" },
);
