import {
  type Query,
  type QueryFunctionContext,
  queryOptions,
  useQuery,
} from "@tanstack/react-query";

import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import {
  type IKeptAddress,
  PRICE_FORM,
} from "@/lib/cijene-api/price-api/kept-address";
import { HAS_PRICE_API } from "@/lib/cijene-api/price-api/read-prices";
import { getSearchVersion } from "@/lib/cijene-api/queries";

/** How long search pages and city prices count as fresh while no newer rebuild is known. */
export const PRICE_STALE_MS = 6 * 60 * 60 * 1000;

const VERSION_STALE_MS = 5 * 60 * 1000;

// Not saved with the queries: after a night Cloudflare may still hold the prices kept under yesterday's rebuild.
let lastCheck: { address: IKeptAddress; at: number } | null = null;

const STAMPED_ROOTS = [
  CIJENE_QUERY_KEYS.productSearchPagesRoot,
  CIJENE_QUERY_KEYS.searchFacetsRoot,
  CIJENE_QUERY_KEYS.locationPricesRoot,
];

const UNSTAMPED_ROOTS = [
  CIJENE_QUERY_KEYS.productRoot,
  CIJENE_QUERY_KEYS.productSearchRoot,
];

type Stamped = { rebuiltAt?: string; pages?: { rebuiltAt?: string }[] };

/** The rebuild a cached answer was fetched under: on a search's first page, otherwise on the answer itself. */
export function stampOf(data: unknown): string | undefined {
  const stamped = data as Stamped | undefined;

  return stamped?.pages?.[0]?.rebuiltAt ?? stamped?.rebuiltAt;
}

// A first request still running was sent under the older rebuild, and invalidating alone would keep its answer.
function isFirstFetch(query: Query): boolean {
  return (
    query.state.data === undefined && query.state.fetchStatus === "fetching"
  );
}

// Set first, so refetches carry the new rebuild; by stamp, so answers saved before any version refresh too.
async function fetchSearchVersion({ client, queryKey }: QueryFunctionContext) {
  const previous = client.getQueryData<string>(queryKey);
  const { rebuiltAt, current } = await getSearchVersion();
  const changed =
    !current || (previous !== undefined && previous !== rebuiltAt);
  const outdated = (query: Query) =>
    query.state.data !== undefined &&
    (!current || stampOf(query.state.data) !== rebuiltAt);

  client.setQueryData(queryKey, rebuiltAt);
  lastCheck = {
    // A private browser cache may still hold the previous unversioned or timestamp-only URL.
    address: current
      ? { v: rebuiltAt, f: PRICE_FORM }
      : { v: `pending-${Date.now()}` },
    at: Date.now(),
  };

  // Product details and single searches have no stamp, so refresh them only when prices change.
  const roots = changed
    ? [...STAMPED_ROOTS, ...UNSTAMPED_ROOTS]
    : STAMPED_ROOTS;
  for (const root of roots) {
    if (changed) {
      await client.cancelQueries({ queryKey: root, predicate: isFirstFetch });
      void client.refetchQueries({
        queryKey: root,
        predicate: (query) => query.state.data === undefined,
        type: "active",
      });
    }
    void client.invalidateQueries({ queryKey: root, predicate: outdated });
  }

  return rebuiltAt;
}

// The last answer is kept offline, as what the next answer is compared against and the rebuild requests carry.
function searchVersionQueryOptions() {
  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.searchVersion,
    queryFn: fetchSearchVersion,
    staleTime: VERSION_STALE_MS,
    refetchInterval: VERSION_STALE_MS,
    retry: 1,
  });
}

/** The backend's last search rebuild, undefined until the first answer or while not needed. */
export function useSearchRebuild(enabled = true): string | undefined {
  return useQuery({ ...searchVersionQueryOptions(), enabled }).data;
}

/** The rebuild a new request is sent and stamped with. */
export function knownRebuild(
  client: QueryFunctionContext["client"],
): string | undefined {
  return client.getQueryData<string>(CIJENE_QUERY_KEYS.searchVersion);
}

/** Stale once saved under another rebuild or none, also after a reload, while a current rebuild is known. */
export function staleUnlessRebuilt(current: string | undefined) {
  return (query: { state: { data?: unknown } }): number => {
    const data = query.state.data;

    return current !== undefined &&
      data !== undefined &&
      stampOf(data) !== current
      ? 0
      : PRICE_STALE_MS;
  };
}

/** What a read adds to its address, only a current rebuild gets the shared cache key. */
export function keptAddress(
  client: QueryFunctionContext["client"],
): IKeptAddress {
  // Our own routes keep nothing by rebuild, so without a price address there is nothing to name.
  if (!HAS_PRICE_API) return {};

  if (lastCheck && Date.now() - lastCheck.at < VERSION_STALE_MS) {
    return lastCheck.address;
  }

  // Never waited for; the next read has it.
  void client.prefetchQuery({ ...searchVersionQueryOptions(), staleTime: 0 });

  return {};
}
