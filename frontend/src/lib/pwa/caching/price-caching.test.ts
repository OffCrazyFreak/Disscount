import { describe, expect, it } from "vitest";

import {
  isPriceApi,
  isSavedPrice,
  mayBeOutdated,
} from "@/lib/pwa/caching/price-caching";

function at(path: string) {
  return new URL(path, "https://api.pingai.eu");
}

describe("which price answers the service worker saves", () => {
  it("saves plain reads and leaves out what must be current", () => {
    expect(isSavedPrice(at("/v1/search?q=kava"), "GET")).toBe(true);
    expect(isSavedPrice(at("/v1/stores"), "GET")).toBe(true);

    expect(isSavedPrice(at("/v1/price-ranges"), "POST")).toBe(false);
    expect(isSavedPrice(at("/v1/price-history?keys=1"), "GET")).toBe(false);
    expect(isSavedPrice(at("/v1/search/version"), "GET")).toBe(false);
    expect(isSavedPrice(at("/v1/offline/458_160"), "GET")).toBe(false);
  });

  it("asks the network first where a saved copy could be older than a newer one", () => {
    expect(mayBeOutdated(at("/v1/products/1"))).toBe(true);
    expect(mayBeOutdated(at("/v1/search?q=kava&v=today"))).toBe(true);
    expect(mayBeOutdated(at("/v1/products/1?v=today&f=1"))).toBe(false);
    expect(mayBeOutdated(at("/v1/stores"))).toBe(false);
  });

  it("knows only our price hosts", () => {
    expect(isPriceApi(new URL("https://api-dev.pingai.eu/v1/chains"))).toBe(
      true,
    );
    expect(isPriceApi(new URL("https://pingai.eu/v1/chains"))).toBe(false);
    expect(isPriceApi(new URL("https://example.com/v1/chains"))).toBe(false);
  });
});
