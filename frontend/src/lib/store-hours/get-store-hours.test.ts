import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  body: {} as unknown,
  status: 200,
  prepared: null as unknown,
}));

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
    state.prepared = null;
    state.body = { stores: [], overlays: [], complete: false };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      String(url).endsWith("/compact")
        ? Response.json(state.prepared, { status: state.prepared ? 200 : 503 })
        : Response.json(state.body, { status: state.status }),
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

  it("passes the worker's prepared hours on as they are", async () => {
    state.prepared = {
      weeklyTemplates: [],
      baseDate: "2026-11-05",
      datedLists: [],
      verifiedTimes: [],
      checkUrls: [],
      stores: {},
      holidays: ["2026-11-18"],
      generatedAt: "2026-11-05T08:00:00.000Z",
      complete: true,
    };
    state.status = 500;

    expect(await load()).toEqual(state.prepared);
  });

  it("fails when the backend cannot answer, so the route sends a problem", async () => {
    state.status = 503;

    await expect(load()).rejects.toThrow("Store hours answered 503");
  });
});
