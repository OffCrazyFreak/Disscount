import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ body: {} as unknown, status: 200 }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/store-hours/build-store-hours", () => ({
  hoursWindow: () => ({ from: "2026-11-05", to: "2026-11-19" }),
  buildStoreHours: () => ({}),
}));

async function load() {
  vi.resetModules();
  const { getStoreHours } = await import("@/lib/store-hours/get-store-hours");
  return getStoreHours();
}

describe("getStoreHours", () => {
  beforeEach(() => {
    state.status = 200;
    state.body = { stores: [], overlays: [], complete: false };
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      Response.json(state.body, { status: state.status }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("passes on whether the worker's weekly crawl has finished", async () => {
    expect((await load()).complete).toBe(false);

    state.body = { stores: [], overlays: [], complete: true };

    expect((await load()).complete).toBe(true);
  });

  it("fails when the backend cannot answer, so the route sends a problem", async () => {
    state.status = 503;

    await expect(load()).rejects.toThrow("Store hours answered 503");
  });
});
