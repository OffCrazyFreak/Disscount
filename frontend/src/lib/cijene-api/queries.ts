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
  type Chains,
  type Offers,
  type PriceHistory,
  priceHistorySchema,
  type PriceProduct,
  type PriceRanges,
  type SearchFacets,
  type SearchResult,
  searchVersionSchema,
  type StoreDirectoryDto,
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
  HAS_PRICE_API,
  readPrices,
} from "@/lib/cijene-api/price-api/read-prices";
import { toShownFacets } from "@/lib/cijene-api/price-api/shown-facets";
import cijeneRouteClient from "@/lib/cijene-api/route-client";
import { canBeBarcodeLookup } from "@/lib/cijene-api/utils/can-be-barcode-lookup";
import { splitCategoryValues } from "@/lib/cijene-api/utils/category-values";
import { buildQueryString } from "@/utils/format/generic";

// The backend refuses a longer query; the words past that rarely change the top matches.
const MAX_QUERY_LENGTH = 100;

export async function listChains(): Promise<ListChainsResponse> {
  return readPrices(listChainsResponseSchema, {
    priceApi: {
      path: "/v1/chains",
      toOurForm: (answer) => toChainList(answer as Chains),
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
      toOurForm: (answer) =>
        toChainStores(answer as StoreDirectoryDto, chainCode),
    },
    ourRoute: { path: `/api/cijene/stores/${chainCode}` },
  });
}

export async function getProductByEan(
  params: GetProductParams,
): Promise<ProductResponse> {
  const { ean, chains } = getProductParamsSchema.parse(params);
  const query = buildQueryString({ chains });

  return readPrices(productResponseSchema, {
    priceApi: {
      path: `/v1/products/${encodeURIComponent(ean)}?${query}`,
      toOurForm: (answer) => toHostedProduct(answer as PriceProduct),
    },
    ourRoute: { path: `/api/cijene/products/${ean}?${query}` },
  });
}

export async function getPriceHistory(
  eans: string[],
  from: string,
): Promise<PriceHistory> {
  const keys = eans.join(",");

  return readPrices(priceHistorySchema, {
    priceApi: {
      path: `/v1/price-history?${buildQueryString({ keys, from })}`,
    },
    ourRoute: {
      path: `/api/cijene/price-history?${buildQueryString({ eans: keys, from })}`,
    },
  });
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
    const product = await getProductByEan({ ean: search.q }).catch(() => null);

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
    v: rebuiltAt,
  });

  return readPrices(productSearchResponseSchema, {
    priceApi: {
      path: `/v1/search?${query}`,
      toOurForm: (answer) => ({
        products: (answer as SearchResult).items.map(toHostedProduct),
      }),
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
    v: rebuiltAt,
  });

  return readPrices(productSearchFacetsSchema, {
    priceApi: {
      path: `/v1/search/facets?${query}`,
      toOurForm: async (answer) =>
        toShownFacets(
          answer as SearchFacets,
          search.category ?? [],
          await loadCategoryNames(search.locale),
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
): Promise<StorePricesResponse> {
  const { eans, chains, city } = getPricesParamsSchema.parse(params);

  return readPrices(storePricesResponseSchema, {
    priceApi: {
      path: `/v1/offers?${buildQueryString({ keys: eans, chains, city })}`,
      toOurForm: (answer) => toHostedStorePrices(answer as Offers),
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
      toOurForm: (answer) => toLocationPrices(answer as PriceRanges),
    },
    ourRoute: {
      // Only the URL changes with v, so the service worker's answer from an older rebuild is not reused.
      path: `/api/cijene/location-prices?${buildQueryString({ eans, chains, city: cities, v: rebuiltAt })}`,
    },
  });
}

export async function getChainStats(): Promise<ChainStatsResponse> {
  return readPrices(chainStatsResponseSchema, {
    priceApi: {
      path: "/v1/chains",
      toOurForm: (answer) => toChainStats(answer as Chains),
    },
    ourRoute: { path: "/api/cijene/chain-stats" },
  });
}

/** Healthy while prices can be read. */
export async function healthCheck(): Promise<HealthCheckResponse> {
  return readPrices(healthCheckResponseSchema, {
    priceApi: {
      path: "/v1/chains",
      toOurForm: () => ({ status: "healthy" }),
    },
    ourRoute: { path: "/api/cijene/health" },
  });
}
