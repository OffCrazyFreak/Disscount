import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cijene-api/client", () => ({ cijeneApiV1Client: {} }));
vi.mock("@/lib/cijene-api/server/store-attributes", () => ({
  getStoreAttributes: async () => new Map(),
}));

const { fetchOwnNearbyStorePrices, fetchOwnStorePrices } =
  await import("@/lib/cijene-api/server/own-prices");

const answers: (() => void)[] = [];
const backend = vi.fn(
  () =>
    new Promise<Response>((resolve) => {
      answers.push(() => resolve(new Response(null, { status: 500 })));
    }),
);

const NEARBY = { keys: ["1"], lat: 45.8, lon: 15.9, radiusKm: 5 } as never;

beforeEach(() => {
  answers.length = 0;
  backend.mockClear();
  vi.stubGlobal("fetch", backend);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("large price answers", () => {
  it("reads two at a time, nearby ones included, while a single product goes ahead", async () => {
    const large = [
      fetchOwnStorePrices({ eans: "1,2" }),
      fetchOwnNearbyStorePrices(NEARBY),
      fetchOwnStorePrices({ eans: "3,4" }),
      fetchOwnNearbyStorePrices(NEARBY),
    ];
    const settled = Promise.allSettled(large);
    await vi.waitFor(() => expect(backend).toHaveBeenCalledTimes(2));

    const single = fetchOwnStorePrices({ eans: "5" }).catch(() => null);
    await vi.waitFor(() => expect(backend).toHaveBeenCalledTimes(3));

    answers[0]();
    await vi.waitFor(() => expect(backend).toHaveBeenCalledTimes(4));

    answers[1]();
    await vi.waitFor(() => expect(backend).toHaveBeenCalledTimes(5));

    answers.forEach((answer) => answer());
    await Promise.all([settled, single]);
  });
});
