import { http, HttpResponse } from "msw/http";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ProductResponse } from "@/lib/cijene-api/schemas";
import { server } from "@/test/msw-server";

// Named .tsx only for the jsdom project, as these reads run in the browser.

const API = "https://api.example";
const headers = { "Access-Control-Allow-Origin": "*" };
const meta = { version: "2026-12-24|2026-12-24T03:00:00Z" };

function euro(amountCents: number) {
  return { amountCents, currency: "EUR" };
}

const HIT = {
  key: "3850000000001",
  name: "Mlijeko",
  brand: "Dukat",
  typeId: "milk",
  aisleId: "dairy-eggs",
  quantity: "1",
  unit: "l",
  chains: [
    {
      chain: "spar",
      code: "1",
      name: "MLIJEKO",
      brand: null,
      category: null,
      unit: null,
      quantity: null,
      minPrice: euro(99),
      maxPrice: euro(139),
      avgPrice: euro(119),
      priceDate: "2026-12-24",
    },
  ],
};

function answer(path: string, body: unknown, status = 200) {
  const asked: URL[] = [];
  server.use(
    http.get(`${API}${path}`, ({ request }) => {
      asked.push(new URL(request.url));
      return HttpResponse.json(body as object, { status, headers });
    }),
  );

  return asked;
}

function queries() {
  return import("@/lib/cijene-api/queries");
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_PRICE_API_URL", API);
});

describe("the price API from the browser", () => {
  it("searches with aisles and types apart, in the form saved searches have", async () => {
    const asked = answer("/v1/search", { items: [HIT], total: 1, meta });
    const { getProductByName } = await queries();

    const { products } = await getProductByName(
      {
        q: "mlijeko",
        limit: 100,
        page: 1,
        category: ["bakery", "dairy-eggs/milk"],
        brand: ["Dukat, d.d."],
      },
      { v: "v1", f: "4" },
    );

    expect(products[0]).toMatchObject({
      ean: HIT.key,
      aisle_id: "dairy-eggs",
      chains: [{ chain: "spar", min_price: 0.99, avg_price: 1.19 }],
    });
    expect(Object.fromEntries(asked[0].searchParams)).toEqual({
      q: "mlijeko",
      aisles: "bakery",
      types: "milk",
      brand: "Dukat, d.d.",
      size: "100",
      page: "1",
      v: "v1",
      f: "4",
    });
  });

  it("does not substitute a national barcode answer for an explicit town search", async () => {
    const { getProductByName } = await queries();
    const search = answer("/v1/search", { items: [], total: 0, meta });
    const direct = answer("/v1/products/:key", {
      ...HIT,
      canonicalKey: HIT.key,
      meta,
    });
    expect(
      (
        await getProductByName({
          q: HIT.key,
          city: ["Split"],
          sort: "price_asc",
        })
      ).products,
    ).toEqual([]);
    expect(direct).toHaveLength(0);
    expect(search[0].searchParams.get("city")).toBe("Split");
  });

  it("looks a typed barcode up first and searches when nobody knows it", async () => {
    const { getProductByName } = await queries();
    const product = { ...HIT, canonicalKey: HIT.key, meta };

    const search = answer("/v1/search", { items: [], total: 0, meta });
    answer(`/v1/products/${HIT.key}`, product);
    expect((await getProductByName({ q: HIT.key })).products).toHaveLength(1);
    expect(search).toHaveLength(0);

    answer(`/v1/products/${HIT.key}`, {}, 404);
    expect((await getProductByName({ q: HIT.key })).products).toEqual([]);
    expect(search).toHaveLength(1);
  });

  it("finds a typed barcode in what the browser already loaded, without a request", async () => {
    const alone = answer("/v1/products/:key", {}, 500);
    const { getProductByName } = await queries();
    const loaded = { ean: HIT.key, name: "Mlijeko" } as ProductResponse;

    const found = await getProductByName(
      { q: HIT.key },
      {},
      async () => loaded,
    );

    expect(found.products).toEqual([loaded]);
    expect(alone).toHaveLength(0);
  });

  it("stops at a busy answer to a typed barcode instead of asking twice", async () => {
    const search = answer("/v1/search", { items: [], total: 0, meta });
    answer(`/v1/products/${HIT.key}`, {}, 429);
    const { getProductByName } = await queries();

    await expect(getProductByName({ q: HIT.key })).rejects.toMatchObject({
      response: { status: 429 },
    });
    expect(search).toHaveLength(0);
  });

  it("asks for a chain's own code once encoded, as a page's address holds it", async () => {
    const asked = answer("/v1/products/:key", {
      ...HIT,
      canonicalKey: HIT.key,
      meta,
    });
    const { getProductByEan } =
      await import("@/lib/cijene-api/price-api/product-lookup");

    await getProductByEan({ ean: "konzum%3A12" });
    await getProductByEan({ ean: "konzum:12" });

    expect(asked.map((url) => url.pathname)).toEqual([
      "/v1/products/konzum%3A12",
      "/v1/products/konzum%3A12",
    ]);
  });

  it("asks our own route when a price is missing, instead of showing zero", async () => {
    const prices = { "1": { min: 1, max: 2 } };
    server.use(
      http.post(`${API}/v1/price-ranges`, () =>
        HttpResponse.json(
          {
            items: [
              {
                productKey: "1",
                minPrice: { amountCents: null, currency: "EUR" },
                maxPrice: euro(135),
              },
            ],
            meta,
          },
          { headers },
        ),
      ),
      http.get("*/api/cijene/location-prices", () =>
        HttpResponse.json({ prices, partial: false }),
      ),
    );
    const { getLocationPrices } = await queries();

    expect(
      await getLocationPrices({ eans: "1", chains: "spar", cities: ["Split"] }),
    ).toEqual({ prices, partial: false });
  });

  it("names the filters in the page's language", async () => {
    answer("/v1/search/facets", {
      aisles: [
        { id: "dairy-eggs", count: 5, types: [{ id: "milk", count: 2 }] },
      ],
      brands: [{ name: "Dukat", count: 4 }],
    });
    const { getSearchFacets } = await queries();

    expect(await getSearchFacets({ q: "mlijeko", locale: "en" })).toEqual({
      aisles: [
        {
          value: "dairy-eggs",
          name: "Dairy, cheese and eggs",
          count: 5,
          types: [
            {
              value: "dairy-eggs/milk",
              name: "Milk, condensed and powdered",
              count: 2,
            },
          ],
        },
      ],
      brands: [{ name: "Dukat", count: 4 }],
    });
  });

  it("asks for town prices in the body and keys the answer by barcode", async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/v1/price-ranges`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          {
            items: [
              { productKey: "1", minPrice: euro(99), maxPrice: euro(135) },
            ],
            meta,
          },
          { headers },
        );
      }),
    );
    const { getLocationPrices } = await queries();

    expect(
      await getLocationPrices({
        eans: "1,2",
        chains: "konzum,spar",
        cities: ["Zagreb", "Split"],
      }),
    ).toEqual({ prices: { "1": { min: 0.99, max: 1.35 } }, partial: false });
    expect(body).toEqual({
      keys: ["1", "2"],
      chains: ["konzum", "spar"],
      cities: ["Zagreb", "Split"],
    });
  });

  it("reads chains, statistics and one chain's stores from two addresses", async () => {
    answer("/v1/chains", {
      items: [
        {
          chain: "ktc",
          priceDate: "2026-12-24",
          prices: 9,
          stores: 35,
          publishedAt: "2026-12-24T03:00:00Z",
        },
      ],
      meta,
    });
    const store = {
      code: "1",
      type: null,
      address: "Ilica 1",
      city: "Zagreb",
      zipcode: null,
      phone: null,
      lat: null,
      lon: null,
      locationSource: null,
    };
    answer("/v1/stores", {
      stores: [
        { chain: "ktc", ...store },
        { chain: "spar", ...store },
      ],
      meta,
      dguDate: null,
    });
    answer("/v1/freshness", {
      status: "ok",
      priceDate: "2026-12-24",
      chains: [],
    });
    const { listChains, getChainStats, listStoresByChain, healthCheck } =
      await queries();

    expect(await listChains()).toEqual({ chains: ["ktc"] });
    expect((await getChainStats()).chain_stats[0].store_count).toBe(35);
    expect((await listStoresByChain("ktc")).stores).toHaveLength(1);
    expect((await healthCheck()).status).toBe("healthy");
  });
});
