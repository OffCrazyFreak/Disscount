import { useSyncExternalStore } from "react";
import {
  defaultShouldDehydrateQuery,
  useQueryClient,
  type Query,
} from "@tanstack/react-query";

import { shouldPersistQuery } from "@/lib/offline/cache/cached-query-keys";

// The persister's own test, minus prices, which the service worker answers from its cache offline and so look fresh.
function isSavedOnDevice(query: Query): boolean {
  return (
    query.queryKey[0] !== "cijene" &&
    defaultShouldDehydrateQuery(query) &&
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
