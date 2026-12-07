import { useMemo } from "react";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { WATCHLIST_QUERY_KEYS } from "@/lib/api/watchlist/keys";
import {
  getCurrentUserWatchlist,
  getWatchlistItemsByProductApiId,
} from "@/lib/api/watchlist/queries";
import { listChanges } from "@/lib/offline/list-queue/list-changes";
import { withQueuedWatchlist } from "@/lib/offline/list-queue/queue-cache";
import { queueReady } from "@/lib/offline/list-queue/queue-state";

/** Saves and removes watches through the offline queue; each call resolves once stored. */
export function useWatchlistChanges() {
  const queryClient = useQueryClient();
  return useMemo(() => {
    const { saveWatch, removeWatch } = listChanges(queryClient);
    return { saveWatch, removeWatch };
  }, [queryClient]);
}

// Changes still in the queue are layered on every answer, so a refetch never hides them.
function currentUserWatchlistQueryOptions() {
  return queryOptions({
    queryKey: WATCHLIST_QUERY_KEYS.me,
    queryFn: async () => {
      await queueReady();
      return withQueuedWatchlist(await getCurrentUserWatchlist());
    },
  });
}

function watchlistItemsByProductQueryOptions(productApiId: string) {
  return queryOptions({
    queryKey: WATCHLIST_QUERY_KEYS.byProduct(productApiId),
    queryFn: async () => {
      await queueReady();
      return withQueuedWatchlist(
        await getWatchlistItemsByProductApiId(productApiId),
        productApiId,
      );
    },
    enabled: !!productApiId,
  });
}

export function useGetCurrentUserWatchlist({ enabled = true } = {}) {
  return useQuery({ ...currentUserWatchlistQueryOptions(), enabled });
}

export function useGetWatchlistItemsByProductApiId(productApiId: string) {
  return useQuery(watchlistItemsByProductQueryOptions(productApiId));
}
