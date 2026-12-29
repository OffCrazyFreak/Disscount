import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { storePrice } from "@/lib/cijene-api/location-prices/test-rows";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rate-limit/limit-by-ip", () => ({
  limitByIp: async () => null,
}));

const mocks = vi.hoisted(() => ({ fetchOwnStorePrices: vi.fn() }));

vi.mock("@/lib/cijene-api/server/backend/own-prices", () => ({
  fetchOwnStorePrices: mocks.fetchOwnStorePrices,
}));

const { GET } = await import("@/app/api/cijene/location-prices/route");

const CITIES = ["Osijek", "Pula", "Split", "Zagreb"];

function request(eanCount: number, cities: string[]) {
  const params = new URLSearchParams({ chains: "konzum" });
  for (let ean = 0; ean < eanCount; ean++) params.append("eans", `ean${ean}`);
  for (const city of cities) params.append("city", city);

  return GET(
    new NextRequest(
      `http://localhost:3000/api/cijene/location-prices?${params}`,
    ),
  );
}

beforeEach(() => {
  mocks.fetchOwnStorePrices.mockReset();
  mocks.fetchOwnStorePrices.mockImplementation(
    async ({ eans, city }: { eans: string; city?: string }) => ({
      data: {
        store_prices: eans
          .split(",")
          // The upstream shape, whose prices are text.
          .map((ean) => ({
            ...storePrice(ean, city ?? "Zagreb", null),
            regular_price: "2.00",
          })),
      },
    }),
  );
});

describe("GET /api/cijene/location-prices", () => {
  it("asks for a page of 100 products country-wide in two halves and answers all of them", async () => {
    const response = await request(100, CITIES);

    const sizes = mocks.fetchOwnStorePrices.mock.calls.map(
      ([{ eans }]) => eans.split(",").length,
    );
    expect(sizes).toEqual([50, 50]);
    expect(Object.keys((await response.json()).prices)).toHaveLength(100);
  });

  it("asks for a single city at once", async () => {
    await request(100, ["Zagreb"]);

    expect(mocks.fetchOwnStorePrices).toHaveBeenCalledOnce();
  });

  it("refuses more products than the backend answers for", async () => {
    const response = await request(301, CITIES);

    expect(response.status).toBe(400);
    expect(mocks.fetchOwnStorePrices).not.toHaveBeenCalled();
  });
});
