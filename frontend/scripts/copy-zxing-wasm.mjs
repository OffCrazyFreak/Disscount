// Copies the barcode scanner's zxing WebAssembly decoder into public/, so the page loads it
// from our own origin instead of the CDN barcode-detector points at by default.
// Runs before `next dev` and `next build` (see package.json). The folder matches
// ZXING_WASM_PATH_PREFIX in src/constants/scanner.ts.
//
// Usage: node scripts/copy-zxing-wasm.mjs
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ZXING_WASM_SHA256,
  ZXING_WASM_VERSION,
} from "barcode-detector/ponyfill";

const WASM_FILE = "zxing_reader.wasm";
const PUBLIC_DIR = join("public", "zxing");

// zxing-wasm is barcode-detector's dependency, not ours, so pnpm only exposes it from there.
const barcodeDetectorEntry = fileURLToPath(
  import.meta.resolve("barcode-detector/ponyfill"),
);
const requireFromBarcodeDetector = createRequire(barcodeDetectorEntry);
const source = requireFromBarcodeDetector.resolve(
  `zxing-wasm/reader/${WASM_FILE}`,
);

const digest = createHash("sha256").update(readFileSync(source)).digest("hex");

if (digest !== ZXING_WASM_SHA256) {
  console.error(
    `${source} does not match the zxing-wasm ${ZXING_WASM_VERSION} that barcode-detector expects.`,
  );
  process.exit(1);
}

const destination = join(PUBLIC_DIR, ZXING_WASM_VERSION, WASM_FILE);

rmSync(PUBLIC_DIR, { recursive: true, force: true });
mkdirSync(dirname(destination), { recursive: true });
copyFileSync(source, destination);

console.log(`Copied zxing-wasm ${ZXING_WASM_VERSION} to ${destination}`);
