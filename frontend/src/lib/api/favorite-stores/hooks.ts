import { useMemo } from "react";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";

import { FAVORITE_STORE_QUERY_KEYS } from "@/lib/api/favorite-stores/keys";
import { getFavoriteStores } from "@/lib/api/favorite-stores/queries";
import { withQueuedFavorites } from "@/lib/offline/queue/cache/queue-cache";
import { queueChange } from "@/lib/offline/queue/queue-change";
import { queueReady } from "@/lib/offline/queue/queue-state";

/** The backend caps the list here too; a longer request is rejected. */
export const MAX_FAVORITE_STORES = 10;

function favoriteStoresQueryOptions() {
  return queryOptions({
    queryKey: FAVORITE_STORE_QUERY_KEYS.all,
    // Changes still in the queue are layered on every answer, so a refetch never hides them.
    queryFn: async () => {
      await queueReady();
      return withQueuedFavorites(await getFavoriteStores());
    },
  });
}

export function useFavoriteStoresQuery({ enabled = true } = {}) {
  return useQuery({ ...favoriteStoresQueryOptions(), enabled });
}

/** Saves the whole list through the offline queue; resolves once stored. */
export function useFavoriteStoreChanges() {
  const queryClient = useQueryClient();

  return useMemo(() => {
    function save(storeKeys: string[]) {
      return queueChange(queryClient, { kind: "favoritesPut", storeKeys });
    }

    return { save };
  }, [queryClient]);
}
