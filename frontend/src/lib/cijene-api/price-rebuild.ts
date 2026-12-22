import {
  type Query,
  type QueryFunctionContext,
  queryOptions,
  useQuery,
} from "@tanstack/react-query";

import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { getSearchVersion } from "@/lib/cijene-api/queries";

/** How long search pages and city prices count as fresh while no newer rebuild is known. */
export const PRICE_STALE_MS = 6 * 60 * 60 * 1000;

const STAMPED_ROOTS = [
  CIJENE_QUERY_KEYS.productSearchPagesRoot,
  CIJENE_QUERY_KEYS.locationPricesRoot,
];

type Stamped = { rebuiltAt?: string; pages?: { rebuiltAt?: string }[] };

/** The rebuild a cached answer was fetched under: on its first page for a search, on itself for city prices. */
export function stampOf(data: unknown): string | undefined {
  const stamped = data as Stamped | undefined;

  return stamped?.pages?.[0]?.rebuiltAt ?? stamped?.rebuiltAt;
}

// Set first, so refetches carry the new rebuild; by stamp, so answers restored before any version still refresh.
async function fetchSearchVersion({ client, queryKey }: QueryFunctionContext) {
  const previous = client.getQueryData<string>(queryKey);
  const rebuiltAt = await getSearchVersion();
  const changed = previous !== undefined && previous !== rebuiltAt;
  const outdated = (query: Query) => {
    const stamp = stampOf(query.state.data);

    return stamp === undefined ? changed : stamp !== rebuiltAt;
  };

  client.setQueryData(queryKey, rebuiltAt);

  for (const queryKey of STAMPED_ROOTS) {
    void client.invalidateQueries({ queryKey, predicate: outdated });
  }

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

/** Stale once saved under an older rebuild, also after a reload; unstamped answers came before it was known. */
export function staleUnlessRebuilt(current: string | undefined) {
  return (query: { state: { data?: unknown } }): number => {
    const savedUnder = stampOf(query.state.data);
    const known = savedUnder !== undefined && current !== undefined;

    return known && savedUnder !== current ? 0 : PRICE_STALE_MS;
  };
}
