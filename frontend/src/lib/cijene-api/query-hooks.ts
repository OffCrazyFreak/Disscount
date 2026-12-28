import {
  infiniteQueryOptions,
  keepPreviousData,
  type QueryClient,
  queryOptions,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import {
  GetProductParams,
  SEARCH_LAST_PAGE,
  SearchFacetsParams,
  SearchProductsParams,
  ProductResponse,
} from "@/lib/cijene-api/schemas";
import {
  listChains,
  listStoresByChain,
  getProductByName,
  getSearchFacets,
  getChainStats,
  healthCheck,
} from "@/lib/cijene-api/queries";
import {
  CIJENE_QUERY_KEYS,
  canonicalizeStorePricesParams,
} from "@/lib/cijene-api/keys";
import {
  knownRebuild,
  keptAddress,
  staleUnlessRebuilt,
  useSearchRebuild,
} from "@/lib/cijene-api/price-rebuild";
import { getProductByEan } from "@/lib/cijene-api/price-api/product-lookup";
import { getStorePrices } from "@/lib/cijene-api/price-api/store-prices";
import { decodeProductId } from "@/utils/links/product-id";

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
// A copied page can say "not offered" for up to an hour after a product is back on sale.
const NOT_OFFERED_STALE_MS = 60 * 1000;

// A product cached before lookups named its aisle refetches at once, or lists would file it under "Ostalo" for hours.
export function productStaleTime(query: {
  state: { data?: ProductResponse };
}): number {
  const product = query.state.data;

  if (product && !("aisle_id" in product)) return 0;

  return product?.chains.length === 0 ? NOT_OFFERED_STALE_MS : PRODUCT_STALE_MS;
}

export function productByEanQueryOptions(params: GetProductParams) {
  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.product(params),
    queryFn: ({ client }) => getProductByEan(params, keptAddress(client)),
    enabled: Boolean(params.ean),
    staleTime: productStaleTime,
  });
}

// A list loads its products together, so only the browser's own copy knows each one when the shop has no signal.
function lookUpThrough(client: QueryClient) {
  return (params: GetProductParams) =>
    client.fetchQuery(productByEanQueryOptions(params));
}

function productSearchQueryOptions(searchParams: SearchProductsParams) {
  const hasQuery = searchParams.q.length > 0;

  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.productSearch(searchParams),
    queryFn: ({ client }) =>
      getProductByName(
        searchParams,
        keptAddress(client),
        lookUpThrough(client),
      ),
    enabled: hasQuery,
    // Old results stay on screen while the next search loads; none show while the search is cleared.
    placeholderData: hasQuery ? keepPreviousData : undefined,
    staleTime: 6 * 60 * 60 * 1000,
  });
}

function storePricesQueryOptions(ean: string) {
  const canonicalParams = canonicalizeStorePricesParams({ eans: ean });

  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.productStorePrices(canonicalParams),
    queryFn: ({ client }) =>
      getStorePrices(
        client,
        // The page's id is still percent encoded, and saved answers are kept under that.
        decodeProductId(canonicalParams.eans),
        keptAddress(client),
      ),
    enabled: Boolean(canonicalParams.eans),
    staleTime: 6 * 60 * 60 * 1000,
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
  useSearchRebuild(Boolean(params.ean));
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
      const page = await getProductByName(
        { ...searchParams, page: pageParam },
        { v: rebuiltAt, ...keptAddress(client) },
        lookUpThrough(client),
      );

      return { ...page, rebuiltAt };
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, _pages, lastPageParam) =>
      lastPage.products.length >= limit && lastPageParam < SEARCH_LAST_PAGE
        ? lastPageParam + 1
        : undefined,
    enabled: hasQuery,
    placeholderData: hasQuery ? keepPreviousData : undefined,
    staleTime: staleUnlessRebuilt(currentRebuild),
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

/** Sent as the results page starts opening, because that page needs a server round trip before it can ask itself. */
export function startSearch(
  client: QueryClient,
  params: Omit<SearchProductsParams, "page">,
) {
  const rebuild = knownRebuild(client);
  // An answer without a known rebuild counts as outdated once one is, so the page would ask a second time.
  if (!params.q || !rebuild) return;

  void client.prefetchInfiniteQuery(productSearchPagesOptions(params, rebuild));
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

export function useGetPrices(
  ean: string,
  { enabled = true }: { enabled?: boolean } = {},
) {
  return useQuery({ ...storePricesQueryOptions(ean), enabled });
}

export function useGetChainStats() {
  return useQuery(chainStatsQueryOptions());
}

export function useHealthCheck() {
  return useQuery(healthCheckQueryOptions());
}
