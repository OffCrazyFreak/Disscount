import {
  infiniteQueryOptions,
  keepPreviousData,
  type Query,
  type QueryFunctionContext,
  queryOptions,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import {
  GetProductParams,
  SEARCH_LAST_PAGE,
  SearchProductsParams,
  GetPricesParams,
  ProductResponse,
} from "@/lib/cijene-api/schemas";
import {
  listChains,
  listStoresByChain,
  getProductByEan,
  getProductByName,
  getPrices,
  getSearchVersion,
  getChainStats,
  healthCheck,
} from "@/lib/cijene-api/queries";
import {
  CIJENE_QUERY_KEYS,
  canonicalizeStorePricesParams,
} from "@/lib/cijene-api/keys";

export function chainsQueryOptions() {
  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.chains,
    queryFn: listChains,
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

// A product cached before lookups named its aisle refetches at once, or lists would file it under "Ostalo" for hours.
export function productStaleTime(query: {
  state: { data?: ProductResponse };
}): number {
  const product = query.state.data;

  return product && !("aisle_id" in product) ? 0 : PRODUCT_STALE_MS;
}

export function productByEanQueryOptions(params: GetProductParams) {
  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.product(params),
    queryFn: () => getProductByEan(params),
    enabled: Boolean(params.ean),
    staleTime: productStaleTime,
  });
}

function productSearchQueryOptions(searchParams: SearchProductsParams) {
  const hasQuery = searchParams.q.length > 0;

  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.productSearch(searchParams),
    queryFn: () => getProductByName(searchParams),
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
    queryFn: () => getPrices(canonicalParams),
    enabled: Boolean(canonicalParams.eans),
    staleTime: 6 * 60 * 60 * 1000,
  });
}

function chainStatsQueryOptions() {
  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.chainStats,
    queryFn: getChainStats,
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

const SEARCH_PAGES_STALE_MS = 6 * 60 * 60 * 1000;

function stampOf(query: Query): string | undefined {
  return (query.state.data as { pages?: { rebuiltAt?: string }[] } | undefined)
    ?.pages?.[0]?.rebuiltAt;
}

// Set first, so refetched pages carry the new rebuild; by stamp, so pages restored before any version still refresh.
async function fetchSearchVersion({ client, queryKey }: QueryFunctionContext) {
  const previous = client.getQueryData<string>(queryKey);
  const rebuiltAt = await getSearchVersion();
  const changed = previous !== undefined && previous !== rebuiltAt;

  client.setQueryData(queryKey, rebuiltAt);
  void client.invalidateQueries({
    queryKey: CIJENE_QUERY_KEYS.productSearchPagesRoot,
    predicate: (query) => {
      const stamp = stampOf(query);

      return stamp === undefined ? changed : stamp !== rebuiltAt;
    },
  });

  return rebuiltAt;
}

// The last answer is kept offline, as what the next answer is compared against and the rebuild requests carry.
function searchVersionQueryOptions() {
  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.searchVersion,
    queryFn: fetchSearchVersion,
    staleTime: 5 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
    retry: 1,
  });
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
      const rebuiltAt = client.getQueryData<string>(
        CIJENE_QUERY_KEYS.searchVersion,
      );
      const page = await getProductByName(
        { ...searchParams, page: pageParam },
        rebuiltAt,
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
    // Pages saved under an older rebuild are stale, also after a reload; unstamped ones came before it was known.
    staleTime: (query) => {
      const savedUnder = query.state.data?.pages[0]?.rebuiltAt;
      const older = savedUnder !== undefined && currentRebuild !== undefined;

      return older && savedUnder !== currentRebuild ? 0 : SEARCH_PAGES_STALE_MS;
    },
  });
}

/** One search page after another, for a list that loads more as it is scrolled. */
export function useSearchProductPages(
  params: Omit<SearchProductsParams, "page">,
) {
  const { data: currentRebuild } = useQuery(searchVersionQueryOptions());

  return useInfiniteQuery(
    productSearchPagesOptions(
      { ...params, q: params.q.trim() },
      currentRebuild,
    ),
  );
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
