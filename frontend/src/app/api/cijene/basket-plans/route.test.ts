import { http, HttpResponse } from "msw";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

import { server } from "@/test/msw-server";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rate-limit/limit-by-ip", () => ({
  limitByIp: async () => null,
}));

const { POST } = await import("@/app/api/cijene/basket-plans/route");

const META = { version: "2026-12-07|2026-12-07T14:07:32Z" };

const STORE = {
  code: "K1",
  type: "supermarket",
  address: "Ilica 1",
  city: "Zagreb",
  zipcode: "10000",
  lat: 45.8131,
  lon: 15.9772,
  distanceKm: 0.03,
};

const ITEMS = [{ key: "3850000000001", amount: 2 }];

function plan(body: unknown) {
  return POST(
    new NextRequest("http://localhost:3000/api/cijene/basket-plans", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
}

describe("POST /api/cijene/basket-plans", () => {
  it("sends the backend a position rounded to about 100 m and passes the plan through uncached", async () => {
    let sent: unknown = null;
    server.use(
      http.post("*/v1/basket-plans", async ({ request }) => {
        sent = await request.json();

        return HttpResponse.json({
          itemCount: 1,
          stores: [
            {
              chain: "konzum",
              store: STORE,
              itemsFound: 1,
              total: { amountCents: 258, currency: "EUR" },
              lines: [
                {
                  key: "3850000000001",
                  unitPrice: { amountCents: 129, currency: "EUR" },
                  total: { amountCents: 258, currency: "EUR" },
                },
              ],
              missingKeys: [],
            },
          ],
          split: null,
          meta: META,
        });
      }),
    );

    const response = await plan({
      items: ITEMS,
      chains: null,
      lat: 45.813049,
      lon: 15.977512,
      radiusKm: 5,
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(sent).toEqual({
      items: ITEMS,
      chains: null,
      lat: 45.813,
      lon: 15.978,
      radiusKm: 5,
    });
    const body = await response.json();
    expect(body.stores[0].total.amountCents).toBe(258);
    expect(body.split).toBeNull();
  });

  it("refuses a position outside Croatia without calling the backend", async () => {
    server.use(
      http.post("*/v1/basket-plans", () => {
        throw new Error("the backend must not be called");
      }),
    );

    const response = await plan({
      items: ITEMS,
      chains: null,
      lat: 51.5,
      lon: -0.12,
      radiusKm: 5,
    });

    expect(response.status).toBe(400);
  });
});
