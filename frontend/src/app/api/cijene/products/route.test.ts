import { http, HttpResponse } from "msw";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { server } from "@/test/msw-server";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rate-limit/limit-by-ip", () => ({
  limitByIp: async () => null,
}));

const { GET } = await import("@/app/api/cijene/products/route");

const BARCODE = "3850102127252";
const META = { version: "2026-12-07|2026-12-07T14:07:32Z" };

// Our backend's search answer (pingai.price.PriceDtos.SearchResultDto).
function searchResult(items: { key: string; name: string }[]) {
  return {
    items: items.map((item) => ({
      ...item,
      brand: "Kraš",
      typeId: null,
      quantity: null,
      unit: null,
      aisleId: null,
      chains: [],
    })),
    total: items.length,
    meta: META,
  };
}

function search(q: string) {
  return GET(
    new NextRequest(
      `http://localhost:3000/api/cijene/products?q=${encodeURIComponent(q)}`,
    ),
  );
}

describe("GET /api/cijene/products", () => {
  beforeEach(() => {
    server.use(
      http.get("*/v1/search/version", () =>
        HttpResponse.json({ rebuiltAt: "2026-12-07T14:07:32Z" }),
      ),
    );
  });

  it("answers bad parameters with a translated problem", async () => {
    const response = await GET(
      new NextRequest("http://localhost:3000/api/cijene/products", {
        headers: { "accept-language": "sl" },
      }),
    );

    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toBe(
      "application/problem+json",
    );
    expect(await response.json()).toEqual({
      status: 400,
      code: "bad_request",
      title: "Neveljavna zahteva",
    });
  });

  it("finds a typed barcode through the lookup a scan uses", async () => {
    // The lookup a scan uses reads our own price backend.
    server.use(
      http.get(`*/v1/products/${BARCODE}`, () =>
        HttpResponse.json({
          key: BARCODE,
          canonicalKey: BARCODE,
          name: "Bananko",
          brand: "Kraš",
          aisleId: "sweets-snacks",
          typeId: null,
          quantity: null,
          unit: null,
          chains: [],
          meta: META,
        }),
      ),
    );

    const response = await search(BARCODE);

    expect(await response.json()).toMatchObject({
      products: [{ ean: BARCODE, name: "Bananko" }],
    });
  });

  it("falls back to the name search for a number no product carries", async () => {
    const unknownNumber = "12345678901234567890";
    server.use(
      http.get(`*/v1/products/${unknownNumber}`, () =>
        HttpResponse.json({ detail: "Not found" }, { status: 404 }),
      ),
      http.get("*/v1/search", () => HttpResponse.json(searchResult([]))),
    );

    const response = await search(unknownNumber);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ products: [] });
  });

  it("still searches by name when the barcode lookup is down", async () => {
    server.use(
      http.get(`*/v1/products/${BARCODE}`, () =>
        HttpResponse.json(null, { status: 500 }),
      ),
      http.get("*/v1/search", () =>
        HttpResponse.json(searchResult([{ key: BARCODE, name: "Bananko" }])),
      ),
    );

    const response = await search(BARCODE);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      products: [{ ean: BARCODE }],
    });
  });

  it("searches by name when the barcode lookup answers a malformed product", async () => {
    server.use(
      http.get(`*/v1/products/${BARCODE}`, () =>
        HttpResponse.json({ ean: BARCODE }),
      ),
      http.get("*/v1/search", () =>
        HttpResponse.json(searchResult([{ key: BARCODE, name: "Bananko" }])),
      ),
    );

    const response = await search(BARCODE);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      products: [{ ean: BARCODE, name: "Bananko" }],
    });
  });

  it("keeps a price rebuild unavailable instead of switching catalogues", async () => {
    const hosted = vi.fn(() => HttpResponse.json({ products: [] }));
    server.use(
      http.get("*/v1/search", () =>
        HttpResponse.json({ code: "error.price.updating" }, { status: 503 }),
      ),
      http.get("*/v1/products", hosted),
    );
    expect((await search("mlijeko")).status).toBeGreaterThanOrEqual(500);
    expect(hosted).not.toHaveBeenCalled();
  });

  it("asks cijene.dev while our backend has not imported a day yet", async () => {
    server.use(
      http.get("*/v1/search", () =>
        HttpResponse.json(
          { code: "error.price.notImported", detail: "No import yet" },
          { status: 503 },
        ),
      ),
      http.get("*/v1/products", () =>
        HttpResponse.json({
          products: [
            {
              ean: BARCODE,
              brand: "Kraš",
              name: "Bananko",
              quantity: null,
              unit: null,
              aisle_id: null,
              chains: [],
            },
          ],
        }),
      ),
    );

    const response = await search("bananko");

    expect(await response.json()).toMatchObject({
      products: [{ ean: BARCODE, name: "Bananko" }],
    });
  });

  // MSW fails any request a test did not declare, so a lookup here would fail the test.
  it("does not spend a barcode lookup on an ordinary search", async () => {
    server.use(
      http.get("*/v1/search", () =>
        HttpResponse.json(searchResult([{ key: BARCODE, name: "Bananko" }])),
      ),
    );

    const response = await search("mlijeko");

    expect(await response.json()).toMatchObject({
      products: [{ name: "Bananko" }],
    });
  });

  it("passes the picked aisles, types and brands on, also for a typed barcode", async () => {
    let asked: URLSearchParams | undefined;
    server.use(
      http.get("*/v1/search", ({ request }) => {
        asked = new URL(request.url).searchParams;

        return HttpResponse.json(searchResult([]));
      }),
    );

    await GET(
      new NextRequest(
        `http://localhost:3000/api/cijene/products?q=${BARCODE}&category=bakery&category=dairy-eggs/milk&brand=Dukat,%20d.d.`,
      ),
    );

    expect(asked?.get("aisles")).toBe("bakery");
    expect(asked?.get("types")).toBe("milk");
    expect(asked?.getAll("brand")).toEqual(["Dukat, d.d."]);
  });

  it("shows only what fits the filters while cijene.dev answers before our first import", async () => {
    const product = (ean: string, brand: string) => ({
      ean,
      brand,
      name: "Mlijeko",
      quantity: null,
      unit: null,
      aisle_id: null,
      chains: [],
    });
    server.use(
      http.get("*/v1/search", () =>
        HttpResponse.json(
          { code: "error.price.notImported", detail: "No import yet" },
          { status: 503 },
        ),
      ),
      http.get("*/v1/products", () =>
        HttpResponse.json({
          products: [product("1", "DUKAT"), product("2", "Vindija")],
        }),
      ),
    );
    const ask = (filter: string) =>
      GET(
        new NextRequest(
          `http://localhost:3000/api/cijene/products?q=mlijeko&${filter}`,
        ),
      );

    expect(await (await ask("brand=Dukat")).json()).toMatchObject({
      products: [{ ean: "1" }],
    });
    expect(await (await ask("category=dairy-eggs")).json()).toEqual({
      products: [],
    });
  });
});
