import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const upstream = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock("@/lib/store-locations/upstream-stores", () => ({
  fetchUpstreamStores: upstream.fetch,
  storeKey: (chain: string, code: string) => `${chain}:${code}`,
}));

const store = {
  chain_code: "konzum",
  code: "K1",
  type: null,
  address: null,
  city: null,
  zipcode: "10000",
  lat: 45.8,
  lon: 15.9,
  phone: null,
};

async function freshModule() {
  vi.resetModules();
  return import("@/lib/cijene-api/server/store-attributes");
}

describe("getStoreAttributes", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    upstream.fetch.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("answers without coordinates after three seconds while cijene.dev's store list is slow", async () => {
    const { getStoreAttributes } = await freshModule();
    upstream.fetch.mockReturnValue(new Promise(() => {}));

    const answer = getStoreAttributes();
    await vi.advanceTimersByTimeAsync(3000);

    expect((await answer).size).toBe(0);
  });

  it("remembers a failure for five minutes instead of asking on every request", async () => {
    const { getStoreAttributes } = await freshModule();
    upstream.fetch.mockRejectedValue(new Error("down"));

    await getStoreAttributes();
    await getStoreAttributes();
    expect(upstream.fetch).toHaveBeenCalledTimes(1);

    upstream.fetch.mockResolvedValue([store]);
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    await getStoreAttributes();
    await vi.runAllTimersAsync();

    expect((await getStoreAttributes()).get("konzum:K1")).toMatchObject({
      lat: 45.8,
      zipcode: "10000",
    });
  });

  it("keeps serving the hour-old list while a refresh runs", async () => {
    const { getStoreAttributes } = await freshModule();
    upstream.fetch.mockResolvedValueOnce([store]);
    await getStoreAttributes();

    upstream.fetch.mockReturnValue(new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);

    expect((await getStoreAttributes()).get("konzum:K1")?.lat).toBe(45.8);
  });
});
