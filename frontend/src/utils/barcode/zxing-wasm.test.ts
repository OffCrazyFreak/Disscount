import {
  purgeZXingModule,
  ZXING_WASM_VERSION,
} from "barcode-detector/ponyfill";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  loadZXingFromOwnOrigin,
  loadZXingReader,
  locateZXingFile,
} from "./zxing-wasm";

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

describe("loadZXingReader", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    purgeZXingModule();
  });

  it("downloads the reader again after a failed try", async () => {
    const download = vi.fn(() => Promise.reject(new TypeError("offline")));
    vi.stubGlobal("fetch", download);
    loadZXingFromOwnOrigin();

    expect(await loadZXingReader()).toBe(false);
    const triesOfFirstCall = download.mock.calls.length;

    expect(await loadZXingReader()).toBe(false);
    expect(download.mock.calls.length).toBeGreaterThan(triesOfFirstCall);
  });
});
