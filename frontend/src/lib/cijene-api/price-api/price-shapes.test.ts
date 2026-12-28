import { describe, expect, it } from "vitest";

import {
  productResponseSchema,
  storePricesResponseSchema,
} from "@/lib/cijene-api/schemas";
import {
  toHostedProduct,
  toHostedStorePrices,
  toShownProduct,
  toStorePrices,
} from "@/lib/cijene-api/price-api/price-shapes";

const meta = { version: "2026-12-07|2026-12-07T14:07:32Z" };
const euro = (amountCents: number) => ({ amountCents, currency: "EUR" });

describe("toHostedStorePrices", () => {
  it("writes prices as decimal text and keeps the store's own fields", () => {
    const hosted = toHostedStorePrices({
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
            zipcode: "10000",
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
    });

    const [konzum, spar] = storePricesResponseSchema.parse(hosted).store_prices;

    expect(hosted.store_prices[0]).toMatchObject({
      regular_price: "1.29",
      special_price: "0.99",
    });
    expect(konzum.store).toMatchObject({
      zipcode: "10000",
      lat: 45.81,
      phone: null,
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

describe("toStorePrices", () => {
  const STORES = ["K1", "K2"];
  const placeOf = (_chain: string, code: string) =>
    STORES.includes(code)
      ? {
          chain_id: 0,
          code,
          type: null,
          address: "Ilica 1",
          city: "Zagreb",
          zipcode: "10000",
          phone: "01 234 567",
          lat: 45.81,
          lon: 15.97,
        }
      : undefined;

  function pricesOf(regularCents: number, specialCents: number | null) {
    const answer = {
      productKey: "3850000000001",
      canonicalKey: "3850000000001",
      prices: [
        {
          chain: "konzum",
          priceDate: "2026-12-28",
          regularPrice: euro(regularCents),
          specialPrice: specialCents === null ? null : euro(specialCents),
          stores: [...STORES, "unknown"],
        },
      ],
      meta,
    };

    return toStorePrices(answer, placeOf);
  }

  it("answers what the screens' own check lets through, as nothing checks it again", () => {
    const shown = pricesOf(129, 99);

    expect(shown.store_prices).toHaveLength(2);
    expect(shown.store_prices[0]).toMatchObject({
      regular_price: 1.29,
      special_price: 0.99,
    });

    const asText = shown.store_prices.map((row) => ({
      ...row,
      regular_price: "1.29",
      special_price: "0.99",
    }));
    expect(storePricesResponseSchema.parse({ store_prices: asText })).toEqual(
      shown,
    );
  });

  it("knows no price where a chain published zero", () => {
    expect(pricesOf(129, 0).store_prices[0].special_price).toBeNull();
    expect(pricesOf(0, null).store_prices[0].regular_price).toBeNull();
  });
});

describe("toShownProduct", () => {
  function chainAt(chain: string, min: number, avg: number, max: number) {
    return {
      chain,
      code: "100",
      name: "Mlijeko",
      brand: null,
      category: null,
      unit: "l",
      quantity: "1",
      minPrice: euro(min),
      maxPrice: euro(max),
      avgPrice: euro(avg),
      priceDate: "2026-12-28",
    };
  }

  it("answers the same as the full check, without a chain that has no price", () => {
    const hit = {
      key: "3850000000001",
      name: "Mlijeko",
      brand: null,
      typeId: null,
      quantity: null,
      unit: null,
      aisleId: "dairy",
      chains: [
        chainAt("konzum", 99, 104, 129),
        chainAt("spar", 0, 110, 120),
        chainAt("lidl", 0, 0, 0),
      ],
    };
    const shown = toShownProduct(hit);

    expect(shown).toEqual(productResponseSchema.parse(toHostedProduct(hit)));
    expect(shown.chains.map(({ min_price }) => min_price)).toEqual([0.99, 1.1]);
  });
});
