import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";

import { BACKEND_ORIGIN } from "@/lib/api/backend-origin";
import {
  getCategories,
  getCategoryProducts,
  getFirstProducts,
  getProductTaxonomy,
} from "@/lib/api/catalog-categories/server";
import { server } from "@/test/msw-server";

vi.mock("server-only", () => ({}));

const PRODUCTS_URL = `${BACKEND_ORIGIN}/v1/categories/bakery/products`;
const META = { version: "2026-12-12|2026-12-12T14:00:00Z" };

function hit(key: string) {
  return {
    key,
    name: "Kruh polubijeli",
    brand: null,
    typeId: "bread",
    quantity: null,
    unit: null,
    aisleId: "bakery",
    chains: [
      {
        chain: "konzum",
        code: "1",
        name: "KRUH POLUBIJELI",
        brand: null,
        category: null,
        unit: null,
        quantity: null,
        minPrice: { amountCents: 129, currency: "EUR" },
        maxPrice: { amountCents: 149, currency: "EUR" },
        avgPrice: { amountCents: 139, currency: "EUR" },
        priceDate: "2026-12-12",
      },
    ],
  };
}

describe("getCategoryProducts", () => {
  it("asks for the zero-based page and the type, and answers priced products", async () => {
    let asked: URLSearchParams | undefined;
    server.use(
      http.get(PRODUCTS_URL, ({ request }) => {
        asked = new URL(request.url).searchParams;

        return HttpResponse.json({ items: [hit("1")], total: 25, meta: META });
      }),
    );

    const listing = await getCategoryProducts("bakery", "bread", 2);

    expect(asked?.get("page")).toBe("1");
    expect(asked?.get("size")).toBe("24");
    expect(asked?.get("type")).toBe("bread");
    expect(listing?.total).toBe(25);
    expect(listing?.products[0]?.chains[0]?.min_price).toBe(1.29);
  });

  it("returns null for an aisle the backend does not know", async () => {
    server.use(
      http.get(
        `${BACKEND_ORIGIN}/v1/categories/nope/products`,
        () => new HttpResponse(null, { status: 404 }),
      ),
    );

    await expect(getCategoryProducts("nope", null, 1)).resolves.toBeNull();
  });

  it("throws on an outage, so the page answers 500", async () => {
    server.use(
      http.get(PRODUCTS_URL, () => new HttpResponse(null, { status: 503 })),
    );

    await expect(getCategoryProducts("bakery", null, 3)).rejects.toThrow("503");
  });

  it("asks again under a two-minute cache when the cached listing is empty", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    server.use(
      http.get(PRODUCTS_URL, ({ request }) => {
        const isRecheck = request.headers.get("X-Cache-Variant") !== null;

        return HttpResponse.json({
          items: isRecheck ? [hit("1")] : [],
          total: isRecheck ? 1 : 0,
          meta: META,
        });
      }),
    );

    const listing = await getCategoryProducts("bakery", null, 4);

    expect(listing?.products).toHaveLength(1);
    expect(fetchSpy.mock.calls.map(([, init]) => init?.next)).toEqual([
      { revalidate: 600 },
      { revalidate: 120 },
    ]);
    // One deadline covers both, so the recheck never doubles the caller's budget.
    const [[, first], [, second]] = fetchSpy.mock.calls;
    expect(second?.signal).toBe(first?.signal);
  });
});

describe("getCategories", () => {
  it("throws on an outage instead of listing no categories", async () => {
    server.use(
      http.get(
        `${BACKEND_ORIGIN}/v1/categories`,
        () => new HttpResponse(null, { status: 500 }),
      ),
    );

    await expect(getCategories()).rejects.toThrow("500");
  });

  it("asks again under a short cache while no aisle has products", async () => {
    let asked = 0;
    server.use(
      http.get(`${BACKEND_ORIGIN}/v1/categories`, () => {
        asked++;

        return HttpResponse.json({ aisles: [], meta: META });
      }),
    );

    await getCategories(1_000);

    expect(asked).toBe(2);
  });
});

describe("getProductTaxonomy", () => {
  const CATEGORY_URL = `${BACKEND_ORIGIN}/v1/products/3850102123456/category`;

  it("reads the aisle and type that list the product", async () => {
    server.use(
      http.get(CATEGORY_URL, () =>
        HttpResponse.json({
          key: "3850102123456",
          aisleId: "bakery",
          typeId: "bread",
        }),
      ),
    );

    await expect(getProductTaxonomy("3850102123456")).resolves.toMatchObject({
      typeId: "bread",
    });
  });

  it("answers null on an outage, so the page only loses that breadcrumb", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    server.use(
      http.get(CATEGORY_URL, () => new HttpResponse(null, { status: 503 })),
    );

    await expect(getProductTaxonomy("3850102123456")).resolves.toBeNull();
  });

  it("answers null quietly for a product no sure label places, and asks only once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let asked = 0;
    const url = `${BACKEND_ORIGIN}/v1/products/3850102999999/category`;
    server.use(
      http.get(url, () => {
        asked++;

        return new HttpResponse(null, { status: 404 });
      }),
    );

    await expect(getProductTaxonomy("3850102999999")).resolves.toBeNull();
    await expect(getProductTaxonomy("3850102999999")).resolves.toBeNull();

    expect(asked).toBe(1);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("getFirstProducts", () => {
  it("answers every aisle's first products from one request", async () => {
    const asked: string[] = [];
    server.use(
      http.get(
        `${BACKEND_ORIGIN}/v1/categories/first-products`,
        ({ request }) => {
          asked.push(new URL(request.url).search);

          return HttpResponse.json({
            aisles: [
              { aisleId: "bakery", items: [hit("1"), hit("2")] },
              { aisleId: "kitchen", items: [] },
            ],
            meta: META,
          });
        },
      ),
    );

    const byAisle = await getFirstProducts(2);

    expect(asked).toEqual(["?size=2"]);
    expect(byAisle.get("bakery")?.map(({ ean }) => ean)).toEqual(["1", "2"]);
    expect(byAisle.get("kitchen")).toEqual([]);
  });

  it("fails on a busy backend, so an answer without products is never cached", async () => {
    server.use(
      http.get(
        `${BACKEND_ORIGIN}/v1/categories/first-products`,
        () => new HttpResponse(null, { status: 429 }),
      ),
    );

    await expect(getFirstProducts(3)).rejects.toThrow("429");
  });
});
