import {
  setZXingModuleOverrides,
  ZXING_WASM_VERSION,
} from "barcode-detector/ponyfill";
import { ZXING_WASM_PATH_PREFIX } from "@/constants/scanner";

const ZXING_WASM_DIRECTORY = `${ZXING_WASM_PATH_PREFIX}${ZXING_WASM_VERSION}/`;

export function locateZXingFile(path: string, prefix: string): string {
  return path.endsWith(".wasm")
    ? `${ZXING_WASM_DIRECTORY}${path}`
    : `${prefix}${path}`;
}

// One shared object, because barcode-detector drops its loaded module whenever the overrides compare unequal.
const SELF_HOSTED_OVERRIDES = { locateFile: locateZXingFile };

export function loadZXingFromOwnOrigin(): void {
  setZXingModuleOverrides(SELF_HOSTED_OVERRIDES);
}
