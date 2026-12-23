import "server-only";

import { z } from "zod";

import {
  type BasketPlanRequest,
  basketPlanSchema,
  type NearbyOffersRequest,
  offersSchema,
  priceHistorySchema,
  priceProductSchema,
  searchFacetsSchema,
  searchResultSchema,
  searchVersionSchema,
} from "@/lib/api/schemas";
import { BACKEND_ORIGIN } from "@/lib/api/backend-origin";
import { cijeneApiV1Client } from "@/lib/cijene-api/client";
import { CijeneApiError } from "@/lib/cijene-api/errors";
import type {
  SearchFacetsParams,
  SearchProductsParams,
} from "@/lib/cijene-api/schemas";
import {
  createAnswerSlots,
  type IAnswerSlots,
} from "@/lib/cijene-api/server/answer-slots";
import { toShownFacets } from "@/lib/cijene-api/server/search-facet-names";
import { splitCategoryValues } from "@/lib/cijene-api/utils/category-values";
import {
  toHostedProduct,
  toHostedStorePrices,
} from "@/lib/cijene-api/server/own-price-shapes";
import { getStoreAttributes } from "@/lib/cijene-api/server/store-attributes";
import { buildQueryString } from "@/utils/format/generic";

const BACKEND_TIMEOUT_MS = 10_000;

// An answer can hold 300,000 store prices, and all visitors share this process and its 1 GB of memory. On globalThis,
// because each route's bundle may load its own copy of this file.
const shared = globalThis as { pingaiLargeAnswers?: IAnswerSlots };
const largeAnswers = (shared.pingaiLargeAnswers ??= createAnswerSlots({
  count: 2,
  waitMs: 8_000,
}));

interface IOwnPriceRequest {
  eans: string;
  chains?: string;
  city?: string;
}

// The same error type the hosted client throws, so withCijeneRoute and the server lookups map both alike.
async function fromBackend(path: string, timeoutMs: number, body?: unknown) {
  let response: Response;

  try {
    response = await fetch(`${BACKEND_ORIGIN}${path}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
      ...(body !== undefined && {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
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
  const fetchPrices = () => fetchStorePrices({ eans, chains, city }, timeoutMs);

  // One product has at most a few thousand store prices, so a product page never waits.
  return eans.includes(",") ? largeAnswers.run(fetchPrices) : fetchPrices();
}

function fetchStorePrices(
  { eans, chains, city }: IOwnPriceRequest,
  timeoutMs: number,
) {
  return beforeFirstImport(
    async () => {
      const query = buildQueryString({ keys: eans, chains, city });
      const [offers, attributes] = await Promise.all([
        fromBackend(`/v1/offers?${query}`, timeoutMs),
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

/** Store prices within a radius of a position; cijene.dev has no radius, so it cannot stand in before an import. */
export async function fetchOwnNearbyStorePrices(request: NearbyOffersRequest) {
  return largeAnswers.run(async () => {
    const [offers, attributes] = await Promise.all([
      fromBackend("/v1/offers/nearby", BACKEND_TIMEOUT_MS, request),
      getStoreAttributes(),
    ]);

    return toHostedStorePrices(
      parseOrLog(offersSchema, offers, "nearby offers"),
      attributes,
    );
  });
}

/** A whole list planned over one store or two near a position (#277), in our own shape; cijene.dev has no such call. */
export async function fetchOwnBasketPlan(request: BasketPlanRequest) {
  return parseOrLog(
    basketPlanSchema,
    await fromBackend("/v1/basket-plans", BACKEND_TIMEOUT_MS, request),
    "basket plan",
  );
}

/** A product's chain prices from our own import, in the shape /v1/products/{ean} of cijene.dev answers. */
export async function fetchOwnProduct(ean: string, chains?: string) {
  const query = buildQueryString({ chains });
  const path = `/products/${encodeURIComponent(ean)}${query && `?${query}`}`;

  return beforeFirstImport(
    async () => {
      const product = await fromBackend(`/v1${path}`, BACKEND_TIMEOUT_MS);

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
  const history = await fromBackend(
    `/v1/price-history?${buildQueryString({ keys: eans, from })}`,
    BACKEND_TIMEOUT_MS,
  );

  return { data: parseOrLog(priceHistorySchema, history, "price history") };
}

/** Products matching a search, best first, from our own catalogue (plan #774, step 5), in cijene.dev's search shape. */
export async function fetchOwnSearch(
  {
    q,
    chains,
    limit,
    sort,
    page,
    category,
    brand,
  }: Omit<SearchProductsParams, "date" | "fuzzy">,
  hosted: () => Promise<{ data: unknown }>,
) {
  return beforeFirstImport(async () => {
    // The backend refuses a query over 100 characters; the words past that rarely change the top matches.
    const query = buildQueryString({
      q: q.slice(0, 100),
      chains,
      ...splitCategoryValues(category),
      brand,
      size: limit,
      sort,
      page,
    });
    const result = parseOrLog(
      searchResultSchema,
      await fromBackend(`/v1/search?${query}`, BACKEND_TIMEOUT_MS),
      "search",
    );

    return { data: { products: result.items.map(toHostedProduct) } };
  }, hosted);
}

/** A search's aisles, types and brands; no fallback, since cijene.dev knows none of our aisles. */
export async function fetchOwnSearchFacets({
  q,
  chains,
  category,
  brand,
  locale,
}: SearchFacetsParams) {
  const query = buildQueryString({
    q: q.slice(0, 100),
    chains,
    ...splitCategoryValues(category),
    brand,
  });
  const facets = parseOrLog(
    searchFacetsSchema,
    await fromBackend(`/v1/search/facets?${query}`, BACKEND_TIMEOUT_MS),
    "search facets",
  );

  return { data: await toShownFacets(facets, category ?? [], locale) };
}

/** When the backend last rebuilt its search table; no fallback, since the hosted search has no such version. */
export async function fetchOwnSearchVersion() {
  const version = parseOrLog(
    searchVersionSchema,
    await fromBackend("/v1/search/version", BACKEND_TIMEOUT_MS),
    "search version",
  );

  return { data: version };
}
