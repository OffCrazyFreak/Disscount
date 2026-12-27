import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/utils/browser/when-idle", () => ({
  whenIdle: (run: () => void) => run(),
}));
async function freshLoader() {
  vi.resetModules();

  return (await import("@/lib/sentry/browser/browser-sentry"))
    .withBrowserSentry;
}

describe("withBrowserSentry", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {});
    vi.doMock("@/lib/sentry/browser/browser-sdk", () => ({ setUser: vi.fn() }));
  });

  it("runs what was asked before the download, in order", async () => {
    const withBrowserSentry = await freshLoader();
    const order: string[] = [];

    withBrowserSentry(() => order.push("first"));
    withBrowserSentry(() => order.push("second"));

    await vi.waitFor(() => expect(order).toEqual(["first", "second"]));
  });

  it("keeps the start-up work for the next try after a blocked download", async () => {
    vi.doMock("@/lib/sentry/browser/browser-sdk", () => {
      throw new Error("blocked");
    });
    const withBrowserSentry = await freshLoader();
    let starts = 0;
    withBrowserSentry(() => starts++);
    await vi.dynamicImportSettled();

    expect(starts).toBe(0);

    vi.doMock("@/lib/sentry/browser/browser-sdk", () => ({ setUser: vi.fn() }));
    withBrowserSentry(() => undefined);

    await vi.waitFor(() => expect(starts).toBe(1));
  });

  it("does nothing on the server", async () => {
    vi.stubGlobal("window", undefined);
    const withBrowserSentry = await freshLoader();
    const run = vi.fn();

    withBrowserSentry(run);
    await vi.dynamicImportSettled();

    expect(run).not.toHaveBeenCalled();
  });
});
