import { http, HttpResponse } from "msw/http";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { httpStatus } from "@/lib/offline/writes/failure-policy";
import { server } from "@/test/msw-server";

// Named .tsx only for the jsdom project, as these reads run in the browser.

const API = "https://api.example";
const headers = { "Access-Control-Allow-Origin": "*" };
const meta = { version: "2026-12-24|2026-12-24T03:00:00Z" };
const UNKNOWN = "3850000000999";

function product(key: string) {
  return {
    key,
    canonicalKey: key,
    name: `Mlijeko ${key}`,
    brand: null,
    aisleId: null,
    typeId: null,
    quantity: null,
    unit: null,
    chains: [],
    meta,
  };
}

function answerTogether(status = 200) {
  const asked: string[][] = [];
  server.use(
    http.get(`${API}/v1/products`, ({ request }) => {
      const keys = new URL(request.url).searchParams.get("keys")!.split(",");
      asked.push(keys);

      return HttpResponse.json(
        {
          items: keys.map((key) => ({
            askedKey: key,
            product: key === UNKNOWN ? null : product(key),
          })),
          meta,
        },
        { status, headers },
      );
    }),
  );

  return asked;
}

function answerAlone() {
  const asked: string[] = [];
  server.use(
    http.get(`${API}/v1/products/:key`, ({ params }) => {
      const key = String(params.key);
      asked.push(key);

      return key === UNKNOWN
        ? HttpResponse.json({}, { status: 404, headers })
        : HttpResponse.json(product(key), { headers });
    }),
  );

  return asked;
}

async function lookUp(...eans: string[]) {
  const { getProductByEan } =
    await import("@/lib/cijene-api/price-api/product-lookup");

  return Promise.allSettled(eans.map((ean) => getProductByEan({ ean })));
}

function names(results: PromiseSettledResult<{ name: string | null }>[]) {
  return results.map((result) =>
    result.status === "fulfilled" ? result.value.name : null,
  );
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_PRICE_API_URL", API);
});

describe("getProductByEan", () => {
  it("sends the lookups of one moment as one request and gives each its own product", async () => {
    const together = answerTogether();
    const alone = answerAlone();

    const results = await lookUp("1", "konzum%3A12", "3");

    expect(names(results)).toEqual([
      "Mlijeko 1",
      "Mlijeko konzum:12",
      "Mlijeko 3",
    ]);
    expect(together).toEqual([["1", "konzum:12", "3"]]);
    expect(alone).toEqual([]);
  });

  it("asks for a single product at its own address", async () => {
    const together = answerTogether();
    const alone = answerAlone();

    expect(names(await lookUp("1"))).toEqual(["Mlijeko 1"]);
    expect(alone).toEqual(["1"]);
    expect(together).toEqual([]);
  });

  it("splits more than a hundred lookups", async () => {
    const together = answerTogether();

    await lookUp(...Array.from({ length: 130 }, (_, index) => `${index}`));

    // Both go out at once, so either can arrive first.
    const sizes = together.map((keys) => keys.length).sort((a, b) => b - a);
    expect(sizes).toEqual([100, 30]);
  });

  it("fails only the unknown product, with the 404 the screens know", async () => {
    answerTogether();
    answerAlone();

    const [known, unknown] = await lookUp("1", UNKNOWN);

    expect(known.status).toBe("fulfilled");
    expect(unknown.status === "rejected" && httpStatus(unknown.reason)).toBe(
      404,
    );
  });

  it("asks one by one when the shared request fails", async () => {
    answerTogether(500);
    const alone = answerAlone();

    expect(names(await lookUp("1", "2"))).toEqual(["Mlijeko 1", "Mlijeko 2"]);
    expect(alone.toSorted()).toEqual(["1", "2"]);
  });

  it("goes straight to our own route when the price address cannot be reached", async () => {
    server.use(http.get(`${API}/v1/products`, () => HttpResponse.error()));
    const alone = answerAlone();
    server.use(
      http.get("*/api/cijene/products/:ean", ({ params }) =>
        HttpResponse.json({
          ean: params.ean,
          name: `Naše ${String(params.ean)}`,
          brand: "",
          quantity: null,
          unit: null,
          chains: [],
        }),
      ),
    );

    expect(names(await lookUp("1", "2"))).toEqual(["Naše 1", "Naše 2"]);
    expect(alone).toEqual([]);
  });

  it("reaches the copies saved on the phone when neither address answers", async () => {
    server.use(
      http.get(`${API}/v1/products`, () => HttpResponse.error()),
      http.get("*/api/cijene/products/:ean", () => HttpResponse.error()),
    );
    const alone = answerAlone();

    expect(names(await lookUp("1", "2"))).toEqual(["Mlijeko 1", "Mlijeko 2"]);
    expect(alone.toSorted()).toEqual(["1", "2"]);
  });

  it("does not ask a busy backend again for each product", async () => {
    answerTogether(429);
    const alone = answerAlone();

    const results = await lookUp("1", "2");

    expect(results.map(({ status }) => status)).toEqual([
      "rejected",
      "rejected",
    ]);
    expect(alone).toEqual([]);
  });
});
