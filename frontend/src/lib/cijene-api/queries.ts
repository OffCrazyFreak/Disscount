import { isAxiosError } from "axios";

import {
  type ListChainsResponse,
  type ListStoresResponse,
  type ProductResponse,
  type ProductSearchResponse,
  type StorePricesResponse,
  type LocationPricesResponse,
  type ChainStatsResponse,
  type HealthCheckResponse,
  type GetProductParams,
  type ProductSearchFacets,
  type SearchFacetsParams,
  type SearchProductsParams,
  type GetPricesParams,
  listChainsResponseSchema,
  listStoresResponseSchema,
  productResponseSchema,
  productSearchResponseSchema,
  storePricesResponseSchema,
  locationPricesResponseSchema,
  chainStatsResponseSchema,
  healthCheckResponseSchema,
  getProductParamsSchema,
  productSearchFacetsSchema,
  searchFacetsParamsSchema,
  searchProductsParamsSchema,
  getPricesParamsSchema,
} from "@/lib/cijene-api/schemas";
import { loadCategoryNames } from "@/i18n/load-category-names";
import {
  chainsSchema,
  freshnessSchema,
  offersSchema,
  type PriceHistory,
  priceHistorySchema,
  priceProductSchema,
  priceRangesSchema,
  searchFacetsSchema,
  searchResultSchema,
  searchVersionSchema,
  storeDirectoryDtoSchema,
} from "@/lib/api/schemas";
import {
  toChainList,
  toChainStats,
  toChainStores,
} from "@/lib/cijene-api/price-api/chain-shapes";
import {
  toHostedProduct,
  toHostedStorePrices,
  toLocationPrices,
} from "@/lib/cijene-api/price-api/price-shapes";
import {
  converted,
  HAS_PRICE_API,
  readPrices,
} from "@/lib/cijene-api/price-api/read-prices";
import { toShownFacets } from "@/lib/cijene-api/price-api/shown-facets";
import cijeneRouteClient from "@/lib/cijene-api/route-client";
import { canBeBarcodeLookup } from "@/lib/cijene-api/utils/can-be-barcode-lookup";
import { splitCategoryValues } from "@/lib/cijene-api/utils/category-values";
import { buildQueryString } from "@/utils/format/generic";
import { decodeProductId } from "@/utils/links/product-id";

/** The backend's KeptAnswers.FORM, so Cloudflare never hands this version an answer kept in another form. */
export const PRICE_FORM = "1";

// Named in the address, so an answer kept by Cloudflare or this device is never asked for again after an import.
function kept(rebuiltAt: string | undefined) {
  return { v: rebuiltAt, f: rebuiltAt && PRICE_FORM };
}

// The backend refuses a longer query; the words past that rarely change the top matches.
const MAX_QUERY_LENGTH = 100;

export async function listChains(
  rebuiltAt?: string,
): Promise<ListChainsResponse> {
  return readPrices(listChainsResponseSchema, {
    priceApi: {
      path: `/v1/chains?${buildQueryString(kept(rebuiltAt))}`,
      toOurForm: converted(chainsSchema, toChainList),
    },
    ourRoute: { path: "/api/cijene/chains" },
  });
}

export async function listStoresByChain(
  chainCode: string,
): Promise<ListStoresResponse> {
  return readPrices(listStoresResponseSchema, {
    priceApi: {
      path: "/v1/stores",
      toOurForm: converted(storeDirectoryDtoSchema, (answer) =>
        toChainStores(answer, chainCode),
      ),
    },
    ourRoute: { path: `/api/cijene/stores/${chainCode}` },
  });
}

/** The ean may come still encoded, straight from a page's address. */
export async function getProductByEan(
  params: GetProductParams,
  rebuiltAt?: string,
): Promise<ProductResponse> {
  const { ean, chains } = getProductParamsSchema.parse(params);

  return readPrices(productResponseSchema, {
    priceApi: {
      path: `/v1/products/${encodeURIComponent(decodeProductId(ean))}?${buildQueryString({ chains, ...kept(rebuiltAt) })}`,
      toOurForm: converted(priceProductSchema, toHostedProduct),
    },
    ourRoute: {
      path: `/api/cijene/products/${ean}?${buildQueryString({ chains, v: rebuiltAt })}`,
    },
  });
}

export async function getPriceHistory(
  eans: string[],
  from: string,
  rebuiltAt?: string,
): Promise<PriceHistory> {
  const keys = eans.join(",");

  return readPrices(priceHistorySchema, {
    priceApi: {
      path: `/v1/price-history?${buildQueryString({ keys, from, ...kept(rebuiltAt) })}`,
    },
    ourRoute: {
      path: `/api/cijene/price-history?${buildQueryString({ eans: keys, from })}`,
    },
  });
}

// A busy moment ends the search too; anything else may still be found by its words.
async function findProduct(ean: string, rebuiltAt?: string) {
  try {
    return await getProductByEan({ ean }, rebuiltAt);
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 429) throw error;

    return null;
  }
}

/** rebuiltAt only changes the URL, so the service worker's cached answer from an older search table is not reused. */
export async function getProductByName(
  params: SearchProductsParams,
  rebuiltAt?: string,
): Promise<ProductSearchResponse> {
  const search = searchProductsParamsSchema.parse(params);
  const ourPath = `/api/cijene/products?${buildQueryString({ ...search, v: rebuiltAt })}`;

  // Only cijene.dev answers for a past day, and only it has a fuzzy mode; our route asks it.
  if (search.date || search.fuzzy !== undefined) {
    const { data } = await cijeneRouteClient.get(ourPath);

    return productSearchResponseSchema.parse(data);
  }

  // Our own route does this lookup itself.
  if (HAS_PRICE_API && canBeBarcodeLookup(search)) {
    const product = await findProduct(search.q, rebuiltAt);

    if (product) return { products: [product] };
  }

  const query = buildQueryString({
    q: search.q.slice(0, MAX_QUERY_LENGTH),
    chains: search.chains,
    ...splitCategoryValues(search.category),
    brand: search.brand,
    size: search.limit,
    sort: search.sort,
    page: search.page,
    ...kept(rebuiltAt),
  });

  return readPrices(productSearchResponseSchema, {
    priceApi: {
      path: `/v1/search?${query}`,
      toOurForm: converted(searchResultSchema, ({ items }) => ({
        products: items.map(toHostedProduct),
      })),
    },
    ourRoute: { path: ourPath },
  });
}

/** What a search can be narrowed to, counted over every match rather than the pages loaded so far. */
export async function getSearchFacets(
  params: SearchFacetsParams,
  rebuiltAt?: string,
): Promise<ProductSearchFacets> {
  const search = searchFacetsParamsSchema.parse(params);
  const query = buildQueryString({
    q: search.q.slice(0, MAX_QUERY_LENGTH),
    chains: search.chains,
    ...splitCategoryValues(search.category),
    brand: search.brand,
    ...kept(rebuiltAt),
  });

  return readPrices(productSearchFacetsSchema, {
    priceApi: {
      path: `/v1/search/facets?${query}`,
      toOurForm: converted(searchFacetsSchema, async (facets) =>
        toShownFacets(
          facets,
          search.category ?? [],
          await loadCategoryNames(search.locale),
        ),
      ),
    },
    ourRoute: {
      path: `/api/cijene/search-facets?${buildQueryString({ ...search, v: rebuiltAt })}`,
    },
  });
}

/** When the backend last rebuilt its search table, so cached search pages older than it are fetched again. */
export async function getSearchVersion(): Promise<string> {
  const { rebuiltAt } = await readPrices(searchVersionSchema, {
    priceApi: { path: "/v1/search/version" },
    ourRoute: { path: "/api/cijene/search-version" },
  });

  return rebuiltAt;
}

export async function getPrices(
  params: GetPricesParams,
  rebuiltAt?: string,
): Promise<StorePricesResponse> {
  const { eans, chains, city } = getPricesParamsSchema.parse(params);

  return readPrices(storePricesResponseSchema, {
    priceApi: {
      path: `/v1/offers?${buildQueryString({ keys: eans, chains, city, ...kept(rebuiltAt) })}`,
      toOurForm: converted(offersSchema, toHostedStorePrices),
    },
    ourRoute: {
      path: `/api/cijene/prices?${buildQueryString({ eans, chains, city })}`,
    },
  });
}

/** One request for any number of cities. */
export async function getLocationPrices(
  { eans, chains, cities }: { eans: string; chains: string; cities: string[] },
  rebuiltAt?: string,
): Promise<LocationPricesResponse> {
  return readPrices(locationPricesResponseSchema, {
    priceApi: {
      path: "/v1/price-ranges",
      body: { keys: eans.split(","), chains: chains.split(","), cities },
      toOurForm: converted(priceRangesSchema, toLocationPrices),
    },
    ourRoute: {
      // Only the URL changes with v, so the service worker's answer from an older rebuild is not reused.
      path: `/api/cijene/location-prices?${buildQueryString({ eans, chains, city: cities, v: rebuiltAt })}`,
    },
  });
}

export async function getChainStats(
  rebuiltAt?: string,
): Promise<ChainStatsResponse> {
  return readPrices(chainStatsResponseSchema, {
    priceApi: {
      path: `/v1/chains?${buildQueryString(kept(rebuiltAt))}`,
      toOurForm: converted(chainsSchema, toChainStats),
    },
    ourRoute: { path: "/api/cijene/chain-stats" },
  });
}

/** Healthy while prices can be read. */
export async function healthCheck(): Promise<HealthCheckResponse> {
  return readPrices(healthCheckResponseSchema, {
    // Never saved or cached, unlike the chains, so an outage shows.
    priceApi: {
      path: "/v1/freshness",
      toOurForm: converted(freshnessSchema, () => ({ status: "healthy" })),
    },
    ourRoute: { path: "/api/cijene/health" },
  });
}
