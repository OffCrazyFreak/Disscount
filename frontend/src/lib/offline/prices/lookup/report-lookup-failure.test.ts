// @vitest-environment jsdom
import * as Sentry from "@sentry/nextjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sentry/browser/browser-sentry");
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

async function freshReport() {
  vi.resetModules();
  const loaded =
    await import("@/lib/offline/prices/lookup/report-lookup-failure");

  return loaded.default;
}

describe("reportLookupFailure", () => {
  beforeEach(() => vi.mocked(Sentry.captureException).mockClear());
  afterEach(() => vi.restoreAllMocks());

  it("reports only the first failure", async () => {
    const report = await freshReport();

    report("broken file");
    report("broken file");

    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it("waits for the connection before reporting", async () => {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const report = await freshReport();

    report("broken file");
    expect(Sentry.captureException).not.toHaveBeenCalled();

    onLine.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));

    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  });
});
