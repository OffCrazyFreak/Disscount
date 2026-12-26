import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sampleServerTrace } from "@/lib/sentry/server-trace-sampler";

function rateFor(url?: string) {
  return sampleServerTrace({
    name: "GET",
    attributes: {},
    inheritOrSampleWith: (fallbackRate) => fallbackRate,
    normalizedRequest: url ? { url } : undefined,
  });
}

describe("sampleServerTrace", () => {
  beforeEach(() => vi.stubEnv("NODE_ENV", "production"));
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    "https://pingai.eu/products/3850102101017",
    "https://pingai.eu/products/3850102101017?ref=share",
    "http://localhost:3000/hr/products/3850102101017",
    "https://pingai.eu/en/products/konzum%3A12",
  ])("records 1 in 100 visits to %s", (url) => {
    expect(rateFor(url)).toBe(0.01);
  });

  it.each([
    "https://pingai.eu/products",
    "https://pingai.eu/products/sitemap/3.xml",
    "https://pingai.eu/api/cijene/products/3850102101017",
    "https://pingai.eu/categories/mlijeko",
    "not a url",
    undefined,
  ])("records 1 in 10 of %s", (url) => {
    expect(rateFor(url)).toBe(0.1);
  });

  it("records nothing of a request whose body names a person", () => {
    expect(rateFor("https://pingai.eu/api/webhooks/resend")).toBe(0);
  });

  it("keeps the decision the browser already made", () => {
    expect(
      sampleServerTrace({
        name: "GET",
        attributes: {},
        inheritOrSampleWith: () => 1,
        normalizedRequest: { url: "https://pingai.eu/products/3850102101017" },
      }),
    ).toBe(1);
  });

  it("records everything outside a production build", () => {
    vi.stubEnv("NODE_ENV", "development");

    expect(rateFor("http://localhost:3000/products/3850102101017")).toBe(1);
  });
});
