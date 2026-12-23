import { http, HttpResponse } from "msw";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { server } from "@/test/msw-server";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
  limitByIp: vi.fn(async (): Promise<number | null> => null),
}));

vi.mock("@/lib/rate-limit/limit-by-ip", () => ({ limitByIp: mocks.limitByIp }));

const { POST } = await import("@/app/api/cijene/nearby-prices/route");

const META = { version: "2026-12-07|2026-12-07T14:07:32Z" };

function nearby(body: unknown) {
  return POST(
    new NextRequest("http://localhost:3000/api/cijene/nearby-prices", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  server.use(
    http.get("*/v1/stores", () =>
      HttpResponse.json({ stores: [], meta: META }),
    ),
  );
});

describe("POST /api/cijene/nearby-prices", () => {
  it("sends the backend a position rounded to about 100 m and answers in the store prices shape", async () => {
    let sent: unknown = null;
    server.use(
      http.post("*/v1/offers/nearby", async ({ request }) => {
        sent = await request.json();

        return HttpResponse.json({
          items: [
            {
              productKey: "3850000000001",
              canonicalKey: "3850000000001",
              chain: "konzum",
              store: {
                code: "K1",
                type: "supermarket",
                address: "Ilica 1",
                city: "Zagreb",
                zipcode: "10000",
                lat: 45.8131,
                lon: 15.9772,
                distanceKm: 0.03,
              },
              priceDate: "2026-12-07",
              regularPrice: { amountCents: 129, currency: "EUR" },
              specialPrice: null,
            },
          ],
          meta: META,
        });
      }),
    );

    const response = await nearby({
      keys: ["3850000000001"],
      chains: null,
      lat: 45.813049,
      lon: 15.977512,
      radiusKm: 5,
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(sent).toEqual({
      keys: ["3850000000001"],
      chains: null,
      lat: 45.813,
      lon: 15.978,
      radiusKm: 5,
    });
    const body = await response.json();
    expect(body.store_prices[0].regular_price).toBe("1.29");
    expect(body.store_prices[0].store).toMatchObject({
      code: "K1",
      lat: 45.8131,
      lon: 15.9772,
    });
  });

  it("refuses a position outside Croatia without calling the backend", async () => {
    server.use(
      http.post("*/v1/offers/nearby", () => {
        throw new Error("the backend must not be called");
      }),
    );

    const response = await nearby({
      keys: ["3850000000001"],
      chains: null,
      lat: 51.5,
      lon: -0.12,
      radiusKm: 5,
    });

    expect(response.status).toBe(400);
  });

  it("refuses a body over the JSON limit instead of parsing it", async () => {
    const response = await nearby({ keys: ["1".repeat(70 * 1024)] });

    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ code: "payload_too_large" });
  });

  it("refuses a visitor over the limit before reading the body", async () => {
    mocks.limitByIp.mockResolvedValueOnce(12);
    const request = new NextRequest(
      "http://localhost:3000/api/cijene/nearby-prices",
      { method: "POST", body: "{}" },
    );

    const response = await POST(request);

    expect(response.status).toBe(429);
    expect(request.bodyUsed).toBe(false);
  });
});
