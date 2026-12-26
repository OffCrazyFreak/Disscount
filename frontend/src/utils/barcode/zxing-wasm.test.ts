import { ZXING_WASM_VERSION } from "barcode-detector/ponyfill";
import { describe, expect, it } from "vitest";
import { locateZXingFile } from "./zxing-wasm";

describe("locateZXingFile", () => {
  it("serves the decoder from our own origin, under the version barcode-detector expects", () => {
    expect(locateZXingFile("zxing_reader.wasm", "https://cdn.example/")).toBe(
      `/zxing/${ZXING_WASM_VERSION}/zxing_reader.wasm`,
    );
  });

  it("leaves any other file where the loader would look for it", () => {
    expect(locateZXingFile("zxing_reader.data", "/chunks/")).toBe(
      "/chunks/zxing_reader.data",
    );
  });
});
