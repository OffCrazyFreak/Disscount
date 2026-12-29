import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { server } from "@/test/msw-server";

vi.mock("server-only", () => ({}));

const nextCache = vi.hoisted(() => ({
  stored: new Map<string, { value: unknown; storedAt: number }>(),
  refreshes: [] as Promise<void>[],
  keyParts: [] as string[][],
  revalidate: [] as (number | false | undefined)[],
}));

// Mirrors Next: only a resolved value is stored, and a stale one is served even when its refresh fails.
vi.mock("next/cache", () => ({
  unstable_cache:
    <A extends unknown[], R>(
      fn: (...args: A) => Promise<R>,
      keyParts: string[],
      options: { revalidate?: number | false },
    ) =>
    async (...args: A): Promise<R> => {
      nextCache.keyParts.push(keyParts);
      nextCache.revalidate.push(options.revalidate);
      const key = `${keyParts.join(",")}-${JSON.stringify(args)}`;

      const refresh = async () => {
        const value = await fn(...args);
        nextCache.stored.set(key, { value, storedAt: Date.now() });
        return value;
      };

      const entry = nextCache.stored.get(key);
      if (!entry) return refresh();

      const ageSeconds = (Date.now() - entry.storedAt) / 1000;
      if (options.revalidate && ageSeconds > options.revalidate) {
        nextCache.refreshes.push(
          refresh().then(
            () => {},
            () => {},
          ),
        );
      }

      return entry.value as R;
    },
}));

// Fresh modules per test, so a miss one test remembers never answers the next.
async function lookups() {
  vi.resetModules();

  return {
    ...(await import("@/lib/cijene-api/server/get-product")),
  };
}

const ONE_MINUTE_MS = 60 * 1000;
const TEN_MINUTES_MS = 10 * ONE_MINUTE_MS;
const ONE_HOUR_MS = 60 * ONE_MINUTE_MS;

const EAN = "5449000000996";
const product = {
  ean: EAN,
  brand: "Coca-Cola",
  name: "Coca-Cola Limenka",
  quantity: null,
  unit: null,
  aisle_id: null,
  chains: [
    {
      chain: "konzum",
      code: "100",
      name: "COCA-COLA",
      brand: null,
      category: null,
      unit: null,
      quantity: null,
      min_price: 0.99,
      max_price: 0.99,
      avg_price: 0.99,
      price_date: "2026-12-07",
    },
  ],
};

const price = { amountCents: 99, currency: "EUR" };

// Our backend's answer for the same product; the lookup turns it into the hosted shape above.
const ownProduct = {
  key: EAN,
  canonicalKey: EAN,
  aisleId: null,
  typeId: null,
  quantity: null,
  unit: null,
  name: "Coca-Cola Limenka",
  brand: "Coca-Cola",
  chains: [
    {
      chain: "konzum",
      code: "100",
      name: "COCA-COLA",
      brand: null,
      category: null,
      unit: null,
      quantity: null,
      minPrice: price,
      maxPrice: price,
      avgPrice: price,
      priceDate: "2026-12-07",
    },
  ],
  meta: { version: "2026-12-07|2026-12-07T14:07:32Z" },
};

function upstreamProduct(status: number, body: object = ownProduct) {
  let calls = 0;

  server.use(
    http.get(`*/v1/products/${EAN}`, () => {
      calls += 1;
      return status === 200
        ? HttpResponse.json(body)
        : new HttpResponse(null, { status });
    }),
  );

  return () => calls;
}

describe("server product lookups", () => {
  beforeEach(() => {
    nextCache.stored.clear();
    nextCache.refreshes.length = 0;
    nextCache.keyParts.length = 0;
    nextCache.revalidate.length = 0;
    vi.useFakeTimers({ toFake: ["Date"] });
    // Coordinates come from the backend's store list.
    server.use(
      http.get("*/v1/search/version", () =>
        HttpResponse.json({ rebuiltAt: "first", current: true }),
      ),
      http.get("*/v1/stores", () =>
        HttpResponse.json({ stores: [], meta: { version: "2026-12-07|x" } }),
      ),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("stops serving the previous name after a search rebuild", async () => {
    const { getServerProduct } = await lookups();
    upstreamProduct(200);
    expect(await getServerProduct(EAN)).toMatchObject({ product });
    server.use(
      http.get("*/v1/search/version", () =>
        HttpResponse.json({ rebuiltAt: "second", current: true }),
      ),
    );
    upstreamProduct(200, { ...ownProduct, name: "Original" });
    expect(await getServerProduct(EAN)).toMatchObject({
      product: { name: "Original" },
    });
  });

  it.each([200, 404])(
    "bypasses a cached %i while prices are ahead of search",
    async (status) => {
      const { getServerProduct } = await lookups();
      upstreamProduct(status);
      await getServerProduct(EAN);
      server.use(
        http.get("*/v1/search/version", () =>
          HttpResponse.json({ rebuiltAt: "first", current: false }),
        ),
      );
      upstreamProduct(200, { ...ownProduct, name: "Latest" });
      expect(await getServerProduct(EAN)).toMatchObject({
        product: { name: "Latest" },
      });
    },
  );

  it.each([200, 503])(
    "briefly remembers new misses while search is stale or unreachable (%i)",
    async (status) => {
      const { getServerProduct } = await lookups();
      server.use(
        http.get("*/v1/search/version", () =>
          HttpResponse.json({ rebuiltAt: "first", current: false }, { status }),
        ),
      );
      const calls = upstreamProduct(404);
      const start = Date.now();
      await getServerProduct(EAN);
      vi.setSystemTime(start + 14_999);
      expect(await getServerProduct(EAN)).toEqual({ status: "missing" });
      expect(calls()).toBe(1);

      vi.setSystemTime(start + 15_000);
      await getServerProduct(EAN);
      expect(calls()).toBe(2);

      server.use(
        http.get("*/v1/search/version", () =>
          HttpResponse.json({ rebuiltAt: "second", current: true }),
        ),
      );
      upstreamProduct(200);
      expect(await getServerProduct(EAN)).toMatchObject({ status: "found" });
    },
  );

  it("forgets a recent miss when a new catalogue is ready", async () => {
    const { getServerProduct } = await lookups();
    upstreamProduct(404);
    expect(await getServerProduct(EAN)).toEqual({ status: "missing" });
    server.use(
      http.get("*/v1/search/version", () =>
        HttpResponse.json({ rebuiltAt: "second", current: true }),
      ),
    );
    upstreamProduct(200);
    expect(await getServerProduct(EAN)).toMatchObject({ status: "found" });
  });

  it("keeps a product for an hour", async () => {
    const { getServerProduct } = await lookups();
    upstreamProduct(200);

    await getServerProduct(EAN);

    expect(nextCache.keyParts).toEqual([["cijene-server-product"]]);
    expect(nextCache.revalidate).toEqual([3600]);
  });

  it("serves a found product from the cache with the time the backend answered", async () => {
    const { getServerProduct } = await lookups();
    const calls = upstreamProduct(200);
    const fetchedAt = Date.now();

    await getServerProduct(EAN);
    vi.setSystemTime(fetchedAt + TEN_MINUTES_MS);
    const second = await getServerProduct(EAN);

    expect(second).toEqual({ status: "found", product, fetchedAt });
    expect(calls()).toBe(1);
  });

  it("asks again a minute after no store offered a product, so its return shows", async () => {
    const { getServerProduct } = await lookups();
    const calls = upstreamProduct(200, { ...ownProduct, chains: [] });
    const firstAnswer = Date.now();

    await getServerProduct(EAN);
    vi.setSystemTime(firstAnswer + ONE_MINUTE_MS - 1);
    expect(await getServerProduct(EAN)).toMatchObject({
      status: "found",
      product: { name: "Coca-Cola Limenka", chains: [] },
    });
    expect(calls()).toBe(1);

    vi.setSystemTime(firstAnswer + ONE_MINUTE_MS);
    upstreamProduct(200);

    expect(await getServerProduct(EAN)).toMatchObject({
      status: "found",
      product,
    });
  });

  it("drops the old prices once no store offers the product", async () => {
    const { getServerProduct } = await lookups();
    upstreamProduct(200);
    const firstAnswer = Date.now();

    await getServerProduct(EAN);
    upstreamProduct(200, { ...ownProduct, chains: [] });
    vi.setSystemTime(firstAnswer + ONE_HOUR_MS + 1);

    // The stale copy is served once while the refresh runs.
    expect(await getServerProduct(EAN)).toMatchObject({ product });
    await Promise.all(nextCache.refreshes);

    expect(await getServerProduct(EAN)).toMatchObject({
      status: "found",
      product: { chains: [] },
    });
  });

  it("remembers a missing product for ten minutes, outside the hourly cache", async () => {
    const { getServerProduct } = await lookups();
    const calls = upstreamProduct(404);
    const firstMiss = Date.now();
    const version = vi.fn(() =>
      HttpResponse.json({ rebuiltAt: "first", current: true }),
    );
    server.use(http.get("*/v1/search/version", version));

    expect(await getServerProduct(EAN)).toEqual({ status: "missing" });
    vi.setSystemTime(firstMiss + TEN_MINUTES_MS - 1);
    expect(await getServerProduct(EAN)).toEqual({ status: "missing" });
    expect(calls()).toBe(1);
    expect(nextCache.stored.size).toBe(0);

    expect(version).toHaveBeenCalledTimes(2);
    vi.setSystemTime(firstMiss + TEN_MINUTES_MS);
    upstreamProduct(200);

    expect(await getServerProduct(EAN)).toMatchObject({ status: "found" });
  });

  it("never stores an outage, so the next request asks again", async () => {
    const { getServerProduct } = await lookups();
    upstreamProduct(503);

    expect(await getServerProduct(EAN)).toEqual({ status: "unavailable" });
    expect(nextCache.stored.size).toBe(0);

    upstreamProduct(200);

    expect(await getServerProduct(EAN)).toMatchObject({ status: "found" });
  });

  it.each([200, 404])(
    "limits hosted %i lookups until the first rebuild",
    async (status) => {
      const { getServerProduct } = await lookups();
      vi.setSystemTime(0);
      const hosted = vi.fn(() =>
        status === 404
          ? new HttpResponse(null, { status })
          : HttpResponse.json({ ...product, chains: [] }),
      );
      server.use(
        http.get("*/v1/search/version", () =>
          HttpResponse.json({ rebuiltAt: "none", current: false }),
        ),
        http.get(`http://localhost:8080/v1/products/${EAN}`, () =>
          HttpResponse.json(
            { code: "error.price.notImported" },
            { status: 503 },
          ),
        ),
        http.get(`https://api.cijene.dev/v1/products/${EAN}`, hosted),
      );
      const expected = status === 404 ? "missing" : "found";
      expect((await getServerProduct(EAN)).status).toBe(expected);
      expect((await getServerProduct(EAN)).status).toBe(expected);
      expect(hosted).toHaveBeenCalledTimes(1);

      vi.setSystemTime(ONE_MINUTE_MS);
      expect((await getServerProduct(EAN)).status).toBe(expected);
      expect(hosted).toHaveBeenCalledTimes(2);

      server.use(
        http.get("*/v1/search/version", () =>
          HttpResponse.json({ rebuiltAt: "first", current: true }),
        ),
      );
      upstreamProduct(200);
      expect(await getServerProduct(EAN)).toMatchObject({
        status: "found",
        product,
      });
      expect(hosted).toHaveBeenCalledTimes(2);
    },
  );

  it("asks cijene.dev while this environment's backend has no imported prices yet", async () => {
    const { getServerProduct } = await lookups();
    server.use(
      http.get(`http://localhost:8080/v1/products/${EAN}`, () =>
        HttpResponse.json({ code: "error.price.notImported" }, { status: 503 }),
      ),
      // Upstream sends prices as text.
      http.get(`https://api.cijene.dev/v1/products/${EAN}`, () =>
        HttpResponse.json({
          ...product,
          chains: product.chains.map((chain) => ({
            ...chain,
            min_price: "0.99",
            max_price: "0.99",
            avg_price: "0.99",
          })),
        }),
      ),
    );

    expect(await getServerProduct(EAN)).toMatchObject({
      status: "found",
      product: { ean: EAN, name: "Coca-Cola Limenka" },
    });
  });

  it("never stores a product of the wrong shape", async () => {
    const { getServerProduct } = await lookups();
    upstreamProduct(200, { key: EAN });

    expect(await getServerProduct(EAN)).toEqual({ status: "unavailable" });
    expect(nextCache.stored.size).toBe(0);
  });
});
