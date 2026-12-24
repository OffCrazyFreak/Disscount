import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import {
  nearbyProduct,
  nearbyStorePrices,
} from "@/lib/cijene-api/nearby/nearby-answers";
import type { INearbyProduct } from "@/lib/offline/prices/lookup/find-nearby";

const EAN = "3850000000001";

function price(store: string, priceCents: number, specialCents?: number) {
  return {
    productId: 1,
    chain: "konzum",
    store,
    date: "2026-12-24",
    priceCents,
    specialCents: specialCents ?? null,
  };
}

vi.mock("@/lib/offline/prices/lookup/ask-nearby", () => ({
  askNearby: async (keys: string[]): Promise<INearbyProduct[]> =>
    keys.includes(EAN)
      ? [
          {
            askedKey: EAN,
            product: {
              id: 1,
              key: EAN,
              name: "Mlijeko",
              brand: null,
              amount: "1",
              unit: "l",
            },
            prices: [price("1", 200), price("2", 220, 150), price("9", 210)],
          },
        ]
      : [],
}));

const client = new QueryClient();

function saveOnline(priceDate: string) {
  client.setQueryData(CIJENE_QUERY_KEYS.productByEan(EAN), {
    ean: EAN,
    aisle_id: "dairy",
    chains: [{ chain: "konzum", name: "Mlijeko 1 l", price_date: priceDate }],
  });
}

beforeEach(() => client.clear());

describe("a product from the phone's own files", () => {
  it("has each chain's shelf prices nearby and keeps the aisle it was known under", async () => {
    saveOnline("2026-12-23");

    expect(await nearbyProduct(client, EAN)).toMatchObject({
      nearby: true,
      name: "Mlijeko",
      aisle_id: "dairy",
      chains: [
        {
          chain: "konzum",
          name: "Mlijeko 1 l",
          min_price: 1.5,
          max_price: 2.1,
          avg_price: 1.87,
          price_date: "2026-12-24",
        },
      ],
    });
  });

  it("never takes the place of online prices from the same day", async () => {
    saveOnline("2026-12-24");

    expect(await nearbyProduct(client, EAN)).toBeNull();
  });

  it("is none for a product no kept store sells", async () => {
    expect(await nearbyProduct(client, "123")).toBeNull();
  });
});

it("gives store prices only for stores whose address is known", async () => {
  expect(await nearbyStorePrices(client, { eans: EAN })).toBeNull();

  client.setQueryData(CIJENE_QUERY_KEYS.storeDirectory, {
    stores: ["1", "2"].map((code) => ({
      chain: "konzum",
      code,
      city: "Zagreb",
    })),
  });
  const answer = await nearbyStorePrices(client, { eans: EAN });

  expect(
    answer?.store_prices.map(({ store, regular_price, special_price }) => [
      store.code,
      regular_price,
      special_price,
    ]),
  ).toEqual([
    ["1", 2, null],
    ["2", 2.2, 1.5],
  ]);
});
