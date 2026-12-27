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
  afterEach(() => vi.unstubAllEnvs());

  it("records 1 in 100 opened product pages", () => {
    expect(rateFor("/products/3850102101017", "pageload")).toBe(0.01);
  });

  it("records 1 in 10 of everything else", () => {
    expect(rateFor("/products", "pageload")).toBe(0.1);
    expect(rateFor("/products/3850102101017", "navigation")).toBe(0.1);
  });
});
