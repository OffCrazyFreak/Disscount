import "server-only";

import { z } from "zod";

import {
  offersSchema,
  priceHistorySchema,
  priceProductSchema,
  searchResultSchema,
} from "@/lib/api/schemas";
import { BACKEND_ORIGIN } from "@/lib/api/backend-origin";
import { cijeneApiV1Client } from "@/lib/cijene-api/client";
import { CijeneApiError } from "@/lib/cijene-api/errors";
import {
  toHostedProduct,
  toHostedStorePrices,
} from "@/lib/cijene-api/server/own-price-shapes";
import { getStoreAttributes } from "@/lib/cijene-api/server/store-attributes";
import { buildQueryString } from "@/utils/format/generic";

const BACKEND_TIMEOUT_MS = 10_000;

interface IOwnPriceRequest {
  eans: string;
  chains?: string;
  city?: string;
}

// The same error type the hosted client throws, so withCijeneRoute and the server lookups map both alike.
async function getFromBackend(path: string, timeoutMs: number) {
  let response: Response;

  try {
    response = await fetch(`${BACKEND_ORIGIN}${path}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new CijeneApiError(504, "Price backend unreachable", null);
  }

  if (!response.ok) {
    throw new CijeneApiError(response.status, "Price backend refused", null);
  }

  return response.json();
}

// A backend answer that breaks the contract is logged here, as withCijeneRoute only logs its own parse.
function parseOrLog<TSchema extends z.ZodType>(
  schema: TSchema,
  body: unknown,
  resource: string,
): z.output<TSchema> {
  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    console.error(
      `[prices] invalid ${resource} answer`,
      z.treeifyError(parsed.error),
    );
    throw parsed.error;
  }

  return parsed.data;
}

// The backend answers 503 until this environment's worker has imported a day, so the app keeps cijene.dev's prices.
async function beforeFirstImport(
  own: () => Promise<{ data: unknown }>,
  hosted: () => Promise<{ data: unknown }>,
): Promise<{ data: unknown }> {
  try {
    return await own();
  } catch (error) {
    if (error instanceof CijeneApiError && error.status === 503)
      return hosted();
    throw error;
  }
}

/** Store prices from our own import (plan #774, step 2), in the shape /v1/prices of cijene.dev answers. */
export async function fetchOwnStorePrices(
  { eans, chains, city }: IOwnPriceRequest,
  timeoutMs = BACKEND_TIMEOUT_MS,
) {
  return beforeFirstImport(
    async () => {
      const query = buildQueryString({ keys: eans, chains, city });
      const [offers, attributes] = await Promise.all([
        getFromBackend(`/v1/offers?${query}`, timeoutMs),
        getStoreAttributes(),
      ]);

      return {
        data: toHostedStorePrices(
          parseOrLog(offersSchema, offers, "offers"),
          attributes,
        ),
      };
    },
    () =>
      cijeneApiV1Client.get(
        `/prices?${buildQueryString({ eans, chains, city })}`,
        { timeout: timeoutMs },
      ),
  );
}

/** A product's chain prices from our own import, in the shape /v1/products/{ean} of cijene.dev answers. */
export async function fetchOwnProduct(ean: string, chains?: string) {
  const query = buildQueryString({ chains });
  const path = `/products/${encodeURIComponent(ean)}${query && `?${query}`}`;

  return beforeFirstImport(
    async () => {
      const product = await getFromBackend(`/v1${path}`, BACKEND_TIMEOUT_MS);

      return {
        data: toHostedProduct(
          parseOrLog(priceProductSchema, product, "product"),
        ),
      };
    },
    () => cijeneApiV1Client.get(path),
  );
}

/** Each chain's price history from a day on (plan #774, step 4); cijene.dev has no such call to fall back to. */
export async function fetchOwnPriceHistory(eans: string, from: string) {
  const history = await getFromBackend(
    `/v1/price-history?${buildQueryString({ keys: eans, from })}`,
    BACKEND_TIMEOUT_MS,
  );

  return { data: parseOrLog(priceHistorySchema, history, "price history") };
}

/** Products matching a search, best first, from our own catalogue (plan #774, step 5), in cijene.dev's search shape. */
export async function fetchOwnSearch(
  { q, chains, limit }: { q: string; chains?: string; limit?: number },
  hosted: () => Promise<{ data: unknown }>,
) {
  return beforeFirstImport(async () => {
    // The backend refuses a query over 100 characters; the words past that rarely change the top matches.
    const query = buildQueryString({ q: q.slice(0, 100), chains, size: limit });
    const result = parseOrLog(
      searchResultSchema,
      await getFromBackend(`/v1/search?${query}`, BACKEND_TIMEOUT_MS),
      "search",
    );

    return { data: { products: result.items.map(toHostedProduct) } };
  }, hosted);
}
