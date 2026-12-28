import { afterEach, expect, it, vi } from "vitest";

import { readHeld } from "@/lib/offline/prices/files/price-files-store";
import { askNearby } from "@/lib/offline/prices/lookup/ask-nearby";

vi.mock("@/lib/offline/prices/files/price-files-store", () => ({
  readHeld: vi.fn(),
}));
vi.mock("@/lib/offline/prices/lookup/report-lookup-failure", () => ({
  default: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("rejects failed scans and lets a later scan read the same barcode", async () => {
  vi.useFakeTimers();
  vi.mocked(readHeld).mockRejectedValueOnce(new Error("storage unavailable"));
  await expect(askNearby(["123"])).rejects.toThrow();
  vi.mocked(readHeld).mockResolvedValue(
    {} as NonNullable<Awaited<ReturnType<typeof readHeld>>>,
  );
  let failed = true;
  class Lookup extends EventTarget {
    postMessage({ id }: { id: number }) {
      const products = [{ askedKey: "123", prices: [{}] }];
      const data = failed ? { id, failure: "read failed" } : { id, products };
      this.dispatchEvent(new MessageEvent("message", { data }));
    }
    terminate() {}
  }
  vi.stubGlobal("Worker", Lookup);
  await expect(askNearby(["123"])).rejects.toThrow();
  failed = false;
  await expect(askNearby(["123"])).resolves.toMatchObject([
    { askedKey: "123" },
  ]);
  vi.runOnlyPendingTimers();
});
