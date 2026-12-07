import type { QueryClient } from "@tanstack/react-query";

import { storeDirectoryQueryOptions } from "@/lib/api/store-directory";
import { storeHoursQueryOptions } from "@/lib/api/store-hours";
import { chainsQueryOptions } from "@/lib/cijene-api/query-hooks";

// Owner decision 2026-12-07: the store data is fetched once and refreshed at most daily in the background.
const BACKGROUND_STALE_MS = 24 * 60 * 60 * 1000;

interface INetworkInformation {
  saveData?: boolean;
}

function wantsToSaveData(): boolean {
  const connection = (
    navigator as Navigator & { connection?: INetworkInformation }
  ).connection;

  return connection?.saveData === true;
}

/** Saves the stores, their hours and the chains for offline use, about 400 KB gzip on the first run. */
export async function prefetchStoreData(queryClient: QueryClient) {
  if (wantsToSaveData()) return;

  await Promise.allSettled([
    queryClient.prefetchQuery({
      ...storeDirectoryQueryOptions(),
      staleTime: BACKGROUND_STALE_MS,
    }),
    queryClient.prefetchQuery({
      ...storeHoursQueryOptions(),
      staleTime: BACKGROUND_STALE_MS,
    }),
    queryClient.prefetchQuery({
      ...chainsQueryOptions(),
      staleTime: BACKGROUND_STALE_MS,
    }),
  ]);
}
