import { QueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { server } from "@/test/msw-server";

// Named .tsx only for the jsdom project, as these reads run in the browser.

const API = "https://api.example";
const headers = { "Access-Control-Allow-Origin": "*" };
const meta = { version: "2026-12-24|2026-12-24T03:00:00Z" };
const EAN = "3850000000001";
const DAY_MS = 24 * 60 * 60 * 1000;

function euro(amountCents: number) {
  return { amountCents, currency: "EUR" };
}

function storeAt(code: string, address: string) {
  return {
    chain: "konzum",
    code,
    type: null,
    address,
    city: "Zagreb",
    zipcode: "10000",
    phone: null,
    lat: 45.81,
    lon: 15.97,
    locationSource: null,
  };
}

const ILICA = storeAt("K1", "Ilica 1");
const VUKOVARSKA = storeAt("K2", "Vukovarska 2");

const ANSWER = {
  productKey: EAN,
  canonicalKey: EAN,
  prices: [
    {
      chain: "konzum",
      priceDate: "2026-12-24",
      regularPrice: euro(129),
      specialPrice: euro(99),
      stores: ["K1", "K2"],
    },
  ],
  meta,
};

function answerPrices(body: unknown = ANSWER, status = 200) {
  const asked: URL[] = [];
  server.use(
    http.get(`${API}/v1/products/:key/stores`, ({ request }) => {
      asked.push(new URL(request.url));
      return HttpResponse.json(body as object, { status, headers });
    }),
  );

  return asked;
}

function answerStores(stores: unknown[]) {
  const asked: string[] = [];
  server.use(
    http.get(`${API}/v1/stores`, ({ request }) => {
      asked.push(new URL(request.url).search);
      return HttpResponse.json({ stores, meta, dguDate: null }, { headers });
    }),
  );

  return asked;
}

function storesAreBusy() {
  server.use(
    http.get(`${API}/v1/stores`, () =>
      HttpResponse.json({}, { status: 429, headers }),
    ),
  );
}

function clientWith(stores?: unknown[], updatedAt = Date.now()) {
  const client = new QueryClient();

  if (stores) {
    client.setQueryData(
      CIJENE_QUERY_KEYS.storeDirectory,
      { stores, generatedAt: new Date(updatedAt).toISOString() },
      { updatedAt },
    );
  }

  return client;
}

async function read(client: QueryClient, ean = EAN) {
  const { getStorePrices } =
    await import("@/lib/cijene-api/price-api/store-prices");

  return getStorePrices(client, ean, { v: "v1", f: "3" });
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_PRICE_API_URL", API);
});

describe("getStorePrices", () => {
  it("answers one row per store, with its place from the store list on the phone", async () => {
    const asked = answerPrices();
    const storesAsked = answerStores([]);

    const { store_prices } = await read(clientWith([ILICA, VUKOVARSKA]));

    expect(store_prices).toHaveLength(2);
    expect(store_prices[1]).toMatchObject({
      chain: "konzum",
      ean: EAN,
      price_date: "2026-12-24",
      regular_price: 1.29,
      special_price: 0.99,
      store: { code: "K2", address: "Vukovarska 2", lat: 45.81 },
    });
    expect(asked[0].search).toBe("?v=v1&f=3");
    expect(storesAsked).toEqual([]);
  });

  it("downloads the store list once on a phone that has none", async () => {
    answerPrices();
    const storesAsked = answerStores([ILICA, VUKOVARSKA]);

    expect((await read(clientWith())).store_prices).toHaveLength(2);
    expect(storesAsked).toEqual([""]);
  });

  it("asks past the saved copies for a newer store list when a price names a store it does not have", async () => {
    answerPrices();
    const storesAsked = answerStores([ILICA, VUKOVARSKA]);

    expect((await read(clientWith([ILICA]))).store_prices).toHaveLength(2);
    expect(storesAsked).toEqual([
      `?${new URLSearchParams({ v: meta.version })}`,
    ]);
  });

  it("leaves out a store the newest list does not name either, and asks once per import", async () => {
    answerPrices();
    const storesAsked = answerStores([ILICA]);
    const client = clientWith([ILICA]);

    expect((await read(client)).store_prices).toHaveLength(1);
    expect((await read(client)).store_prices).toHaveLength(1);
    expect(storesAsked).toHaveLength(1);
  });

  it("needs no store list for a product no store offers now", async () => {
    answerPrices({ ...ANSWER, prices: [] });
    server.use(http.get(`${API}/v1/stores`, () => new Promise(() => {})));

    expect(await read(clientWith())).toEqual({ store_prices: [] });
  });

  it("shows prices from yesterday's store list without waiting for the new one", async () => {
    answerPrices();
    server.use(http.get(`${API}/v1/stores`, () => new Promise(() => {})));
    const old = clientWith([ILICA, VUKOVARSKA], Date.now() - 2 * DAY_MS);

    expect((await read(old)).store_prices).toHaveLength(2);
  });

  it("shows the stores it knows when a newer store list cannot be read", async () => {
    answerPrices();
    storesAreBusy();

    expect((await read(clientWith([ILICA]))).store_prices).toHaveLength(1);
  });

  it("asks our own route, which needs no list, when a first store list cannot be read", async () => {
    answerPrices();
    storesAreBusy();
    server.use(
      http.get("*/api/cijene/prices", () =>
        HttpResponse.json({ store_prices: [] }),
      ),
    );

    expect(await read(clientWith())).toEqual({ store_prices: [] });
  });

  it("asks our own route when the price API fails", async () => {
    answerPrices({}, 500);
    answerStores([ILICA]);
    const asked: string[] = [];
    server.use(
      http.get("*/api/cijene/prices", ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json({ store_prices: [] });
      }),
    );

    expect(await read(clientWith([ILICA]), "konzum:12")).toEqual({
      store_prices: [],
    });
    expect(asked).toEqual(["?eans=konzum%3A12"]);
  });
});
