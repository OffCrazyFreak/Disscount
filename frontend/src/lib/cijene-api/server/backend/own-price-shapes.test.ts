import { describe, expect, it } from "vitest";

import {
  productResponseSchema,
  storePricesResponseSchema,
} from "@/lib/cijene-api/schemas";
import {
  toHostedProduct,
  toHostedStorePrices,
} from "@/lib/cijene-api/server/backend/own-price-shapes";

const meta = { version: "2026-12-07|2026-12-07T14:07:32Z" };
const euro = (amountCents: number) => ({ amountCents, currency: "EUR" });

describe("toHostedStorePrices", () => {
  it("writes prices as decimal text and takes coordinates, phone and a missing zipcode from cijene.dev's store list", () => {
    const hosted = toHostedStorePrices(
      {
        items: [
          {
            productKey: "3850000000001",
            canonicalKey: "3850000000001",
            chain: "konzum",
            store: {
              code: "K1",
              type: null,
              address: "Ilica 1",
              city: "Zagreb",
              zipcode: null,
              lat: 45.81,
              lon: 15.97,
              distanceKm: null,
            },
            priceDate: "2026-12-07",
            regularPrice: euro(129),
            specialPrice: euro(99),
          },
          {
            productKey: "3850000000001",
            canonicalKey: "3850000000001",
            chain: "spar",
            store: {
              code: "S1",
              type: null,
              address: null,
              city: "Split",
              zipcode: "21000",
              lat: null,
              lon: null,
              distanceKm: null,
            },
            priceDate: "2026-12-06",
            regularPrice: euro(1000),
            specialPrice: null,
          },
        ],
        meta,
      },
      new Map([["konzum:K1", { phone: "01 111", zipcode: "10000" }]]),
    );

    const [konzum, spar] = storePricesResponseSchema.parse(hosted).store_prices;

    expect(hosted.store_prices[0]).toMatchObject({
      regular_price: "1.29",
      special_price: "0.99",
    });
    expect(konzum.store).toMatchObject({
      zipcode: "10000",
      lat: 45.81,
      phone: "01 111",
    });
    expect(spar.regular_price).toBe(10);
    expect(spar.special_price).toBeNull();
    expect(spar.store).toMatchObject({ zipcode: "21000", lat: null });
  });
});

describe("toHostedProduct", () => {
  it("names the main key only for a key linked to another product", () => {
    const linked = {
      key: "2000000040592",
      canonicalKey: "3850135239571",
      name: "Kruh",
      brand: null,
      aisleId: null,
      typeId: null,
      quantity: null,
      unit: null,
      chains: [],
      meta,
    };

    expect(
      productResponseSchema.parse(toHostedProduct(linked)).canonical_ean,
    ).toBe("3850135239571");
    expect(
      toHostedProduct({ ...linked, canonicalKey: linked.key }),
    ).not.toHaveProperty("canonical_ean");
  });

  it("names no other key for a search hit, which is always under its main key", () => {
    const hit = {
      key: "3850135239571",
      name: "Kruh",
      brand: null,
      typeId: "bread",
      quantity: null,
      unit: null,
      aisleId: "bakery",
      chains: [],
    };

    expect(toHostedProduct(hit)).not.toHaveProperty("canonical_ean");
  });

  it("carries the aisle the category pages list the product under, so a list can group it", () => {
    const hit = {
      key: "3850135239571",
      name: "Kruh",
      brand: null,
      typeId: "bread",
      quantity: null,
      unit: null,
      aisleId: "bakery",
      chains: [],
    };

    expect(productResponseSchema.parse(toHostedProduct(hit)).aisle_id).toBe(
      "bakery",
    );
  });

  it("answers empty quantity and unit, and an empty name when no chain names one, as cijene.dev does", () => {
    const hosted = toHostedProduct({
      key: "3850000000001",
      canonicalKey: "3850000000001",
      name: null,
      brand: "Dukat",
      aisleId: null,
      typeId: null,
      quantity: null,
      unit: null,
      chains: [
        {
          chain: "konzum",
          code: "100",
          name: null,
          brand: null,
          category: null,
          unit: "l",
          quantity: "1",
          minPrice: euro(99),
          maxPrice: euro(139),
          avgPrice: euro(119),
          priceDate: "2026-12-07",
        },
      ],
      meta,
    });

    expect(hosted).toMatchObject({
      ean: "3850000000001",
      name: "",
      quantity: null,
      unit: null,
    });
    expect(productResponseSchema.parse(hosted).chains[0]).toMatchObject({
      min_price: 0.99,
      max_price: 1.39,
      avg_price: 1.19,
    });
  });
});
