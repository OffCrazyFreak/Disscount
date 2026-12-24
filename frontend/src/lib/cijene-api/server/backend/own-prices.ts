import "server-only";

import {
  type BasketPlanRequest,
  basketPlanSchema,
  offersSchema,
  priceHistorySchema,
  priceProductSchema,
  searchFacetsSchema,
  searchResultSchema,
  searchVersionSchema,
} from "@/lib/api/schemas";
import { cijeneApiV1Client } from "@/lib/cijene-api/client";
import type {
  SearchFacetsParams,
  SearchProductsParams,
} from "@/lib/cijene-api/schemas";
import {
  createAnswerSlots,
  type IAnswerSlots,
} from "@/lib/cijene-api/server/answer-slots";
import {
  BACKEND_TIMEOUT_MS,
  beforeFirstImport,
  fromBackend,
  parseOrLog,
} from "@/lib/cijene-api/server/backend/price-backend";
import { toShownFacets } from "@/lib/cijene-api/server/backend/search-facet-names";
import { splitCategoryValues } from "@/lib/cijene-api/utils/category-values";
import {
  toHostedProduct,
  toHostedStorePrices,
} from "@/lib/cijene-api/server/backend/own-price-shapes";
import { getStoreAttributes } from "@/lib/cijene-api/server/store-attributes";
import { buildQueryString } from "@/utils/format/generic";

// All visitors share 1 GB and one answer can hold 300,000 prices; on globalThis, as each route may load its own copy.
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

/** Store prices from our own import (plan #774, step 2), in the shape /v1/prices of cijene.dev answers. */
export async function fetchOwnStorePrices(
  { eans, chains, city }: IOwnPriceRequest,
  timeoutMs = BACKEND_TIMEOUT_MS,
) {
  function fetchPrices() {
    return fetchStorePrices({ eans, chains, city }, timeoutMs);
  }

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
