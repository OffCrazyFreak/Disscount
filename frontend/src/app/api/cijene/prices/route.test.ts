import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rate-limit/limit-by-ip", () => ({
  limitByIp: async () => null,
}));

const mocks = vi.hoisted(() => ({ fetchOwnStorePrices: vi.fn() }));

vi.mock("@/lib/cijene-api/server/backend/own-prices", () => ({
  fetchOwnStorePrices: mocks.fetchOwnStorePrices,
}));

const { GET } = await import("@/app/api/cijene/prices/route");

function request(eanCount: number, city = "") {
  const eans = Array.from({ length: eanCount }, (_, ean) => `ean${ean}`);

  return GET(
    new NextRequest(
      `http://localhost:3000/api/cijene/prices?eans=${eans.join(",")}&city=${city}`,
    ),
  );
}

beforeEach(() => {
  mocks.fetchOwnStorePrices.mockReset();
  mocks.fetchOwnStorePrices.mockResolvedValue({ data: { store_prices: [] } });
});

describe("GET /api/cijene/prices", () => {
  it("answers for a few products", async () => {
    expect((await request(10)).status).toBe(200);
  });

  it("answers a page of products in one city, as older app versions ask", async () => {
    expect((await request(100, "Zagreb")).status).toBe(200);
    expect((await request(101, "Zagreb")).status).toBe(400);
  });

  it("refuses a list long enough for a country-wide answer", async () => {
    expect((await request(11)).status).toBe(400);
    expect(mocks.fetchOwnStorePrices).not.toHaveBeenCalled();
  });
});
