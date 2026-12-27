// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sampleBrowserTrace } from "@/lib/sentry/browser/browser-trace-sampler";

function rateFor(path: string, op: string) {
  window.history.replaceState(null, "", path);

  return sampleBrowserTrace({
    name: path,
    attributes: { "sentry.op": op },
    inheritOrSampleWith: (fallbackRate) => fallbackRate,
  });
}

describe("sampleBrowserTrace", () => {
  beforeEach(() => vi.stubEnv("NODE_ENV", "production"));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("records 1 in 100 opened product pages", () => {
    expect(rateFor("/products/3850102101017", "pageload")).toBe(0.01);
  });

  it("records 1 in 10 of everything else", () => {
    expect(rateFor("/products", "pageload")).toBe(0.1);
    expect(rateFor("/products/3850102101017", "navigation")).toBe(0.1);
  });

  it("goes by the page that was opened, not the one moved to since", () => {
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([
      { name: "https://pingai.eu/products/3850102101017" } as PerformanceEntry,
    ]);

    expect(rateFor("/products", "pageload")).toBe(0.01);
  });
});
