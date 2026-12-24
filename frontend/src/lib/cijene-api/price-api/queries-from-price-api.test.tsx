import { http, HttpResponse } from "msw/http";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { server } from "@/test/msw-server";

// Named .tsx only for the jsdom project, as these reads run in the browser.

const API = "https://api.example";
const headers = { "Access-Control-Allow-Origin": "*" };
const meta = { version: "2026-12-24|2026-12-24T03:00:00Z" };
const euro = (amountCents: number) => ({ amountCents, currency: "EUR" });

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

const queries = () => import("@/lib/cijene-api/queries");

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
      "v1",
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
    });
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
          types: [{ value: "dairy-eggs/milk", name: "Milk", count: 2 }],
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
    const { listChains, getChainStats, listStoresByChain, healthCheck } =
      await queries();

    expect(await listChains()).toEqual({ chains: ["ktc"] });
    expect((await getChainStats()).chain_stats[0].store_count).toBe(35);
    expect((await listStoresByChain("ktc")).stores).toHaveLength(1);
    expect((await healthCheck()).status).toBe("healthy");
  });
});
