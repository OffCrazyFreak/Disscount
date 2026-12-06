import { useSyncExternalStore } from "react";
import { useQueryClient, type Query } from "@tanstack/react-query";

import { shouldPersistQuery } from "@/lib/offline/cache/cached-query-keys";

// The service worker answers price queries from its own cache offline, which would make them look fresh.
function isSavedOnDevice(query: Query): boolean {
  return (
    query.queryKey[0] !== "cijene" &&
    shouldPersistQuery(query.queryKey) &&
    query.state.data !== undefined
  );
}

function newestSavedDataAt(queries: Query[]): number {
  return queries.reduce(
    (newest, query) =>
      isSavedOnDevice(query)
        ? Math.max(newest, query.state.dataUpdatedAt)
        : newest,
    0,
  );
}

/** When the newest data this device keeps offline arrived; 0 when nothing is saved. */
export function useNewestSavedDataAt(): number {
  const queryCache = useQueryClient().getQueryCache();

  return useSyncExternalStore(
    (onChange) => queryCache.subscribe(onChange),
    () => newestSavedDataAt(queryCache.getAll()),
    () => 0,
  );
}
