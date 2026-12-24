import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import {
  GetProductParams,
  SEARCH_LAST_PAGE,
  SearchFacetsParams,
  SearchProductsParams,
  GetPricesParams,
  ProductResponse,
} from "@/lib/cijene-api/schemas";
import {
  listChains,
  listStoresByChain,
  getProductByEan,
  getProductByName,
  getSearchFacets,
  getPrices,
  getChainStats,
  healthCheck,
} from "@/lib/cijene-api/queries";
import {
  nearbyProduct,
  nearbyStorePrices,
} from "@/lib/cijene-api/nearby/nearby-answers";
import { orNearby, orNearbyIfGone } from "@/lib/cijene-api/nearby/or-nearby";
import {
  CIJENE_QUERY_KEYS,
  canonicalizeStorePricesParams,
} from "@/lib/cijene-api/keys";
import { canBeBarcodeLookup } from "@/lib/cijene-api/utils/can-be-barcode-lookup";
import {
  knownRebuild,
  keptAddress,
  staleUnlessRebuilt,
  useSearchRebuild,
} from "@/lib/cijene-api/price-rebuild";

export function chainsQueryOptions() {
  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.chains,
    queryFn: ({ client }) => listChains(keptAddress(client)),
    staleTime: 24 * 60 * 60 * 1000,
  });
}

function storesByChainQueryOptions(chainCode: string) {
  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.storesByChain(chainCode),
    queryFn: () => listStoresByChain(chainCode),
    enabled: Boolean(chainCode),
    staleTime: 30 * 60 * 1000,
  });
}

const PRODUCT_STALE_MS = 6 * 60 * 60 * 1000;

// Refetches at once when it came from this phone's files, or was cached before lookups named its aisle.
export function productStaleTime(query: {
  state: { data?: ProductResponse };
}): number {
  const product = query.state.data;

  return product && (product.nearby || !("aisle_id" in product))
    ? 0
    : PRODUCT_STALE_MS;
}

export function productByEanQueryOptions(params: GetProductParams) {
  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.product(params),
    queryFn: (context) =>
      orNearby(
        context,
        () => getProductByEan(params, keptAddress(context.client)),
        () => nearbyProduct(context.client, params.ean),
      ),
    enabled: Boolean(params.ean),
    staleTime: productStaleTime,
    networkMode: "offlineFirst",
  });
}

function productSearchQueryOptions(searchParams: SearchProductsParams) {
  const hasQuery = searchParams.q.length > 0;

  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.productSearch(searchParams),
    queryFn: ({ client }) =>
      getProductByName(searchParams, keptAddress(client)),
    enabled: hasQuery,
    // Old results stay on screen while the next search loads; none show while the search is cleared.
    placeholderData: hasQuery ? keepPreviousData : undefined,
    staleTime: 6 * 60 * 60 * 1000,
  });
}

function storePricesQueryOptions(params: GetPricesParams) {
  const canonicalParams = canonicalizeStorePricesParams(params);

  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.productStorePrices(canonicalParams),
    queryFn: (context) =>
      orNearby(
        context,
        () => getPrices(canonicalParams, keptAddress(context.client)),
        () => nearbyStorePrices(context.client, canonicalParams),
      ),
    enabled: Boolean(canonicalParams.eans),
    staleTime: ({ state }) => (state.data?.nearby ? 0 : PRODUCT_STALE_MS),
    networkMode: "offlineFirst",
  });
}

function chainStatsQueryOptions() {
  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.chainStats,
    queryFn: ({ client }) => getChainStats(keptAddress(client)),
    staleTime: 6 * 60 * 60 * 1000,
  });
}

function healthCheckQueryOptions() {
  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.health,
    queryFn: healthCheck,
    staleTime: 30 * 1000,
    retry: 1,
  });
}

export function useListChains() {
  return useQuery(chainsQueryOptions());
}

export function useListStoresByChain(
  chainCode: string,
  { enabled = true } = {},
) {
  const options = storesByChainQueryOptions(chainCode);

  return useQuery({ ...options, enabled: enabled && options.enabled });
}

export function useGetProductByEan(params: GetProductParams) {
  return useQuery(productByEanQueryOptions(params));
}

// A full page means the backend may have more; the hosted fallback answers one page only.
function productSearchPagesOptions(
  searchParams: Omit<SearchProductsParams, "page">,
  currentRebuild: string | undefined,
) {
  const hasQuery = searchParams.q.length > 0;
  const limit = searchParams.limit ?? 100;

  return infiniteQueryOptions({
    queryKey: CIJENE_QUERY_KEYS.productSearchPages(searchParams),
    queryFn: async ({ client, pageParam }) => {
      const rebuiltAt = knownRebuild(client);
      const search = { ...searchParams, page: pageParam };
      const page = await orNearbyIfGone(
        () =>
          getProductByName(search, { v: rebuiltAt, ...keptAddress(client) }),
        async () => {
          const product = canBeBarcodeLookup(search)
            ? await nearbyProduct(client, search.q)
            : null;

          return product && { products: [product] };
        },
      );

      // Unstamped, a product from this phone's own files is asked for again once there is a connection.
      return {
        ...page,
        rebuiltAt: page.products.some(({ nearby }) => nearby)
          ? undefined
          : rebuiltAt,
      };
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, _pages, lastPageParam) =>
      lastPage.products.length >= limit && lastPageParam < SEARCH_LAST_PAGE
        ? lastPageParam + 1
        : undefined,
    enabled: hasQuery,
    placeholderData: hasQuery ? keepPreviousData : undefined,
    staleTime: staleUnlessRebuilt(currentRebuild),
    // A scanned barcode can be answered from this phone's own files.
    networkMode: canBeBarcodeLookup(searchParams) ? "offlineFirst" : "online",
  });
}

/** One search page after another, for a list that loads more as it is scrolled. */
export function useSearchProductPages(
  params: Omit<SearchProductsParams, "page">,
) {
  const currentRebuild = useSearchRebuild();

  return useInfiniteQuery(
    productSearchPagesOptions(
      { ...params, q: params.q.trim() },
      currentRebuild,
    ),
  );
}

/** The search's filter options; the last ones stay while the next load, as the results do. */
export function useSearchFacets(params: SearchFacetsParams) {
  const hasQuery = params.q.length > 0;
  const currentRebuild = useSearchRebuild(hasQuery);

  return useQuery({
    queryKey: CIJENE_QUERY_KEYS.searchFacets(params),
    queryFn: async ({ client }) => {
      const rebuiltAt = knownRebuild(client);

      return {
        ...(await getSearchFacets(params, {
          v: rebuiltAt,
          ...keptAddress(client),
        })),
        rebuiltAt,
      };
    },
    enabled: hasQuery,
    placeholderData: hasQuery ? keepPreviousData : undefined,
    staleTime: staleUnlessRebuilt(currentRebuild),
  });
}

export function useGetProductByName(params: SearchProductsParams) {
  return useQuery(productSearchQueryOptions({ ...params, q: params.q.trim() }));
}

export function useGetPrices(params: GetPricesParams) {
  return useQuery(storePricesQueryOptions(params));
}

export function useGetChainStats() {
  return useQuery(chainStatsQueryOptions());
}

export function useHealthCheck() {
  return useQuery(healthCheckQueryOptions());
}
