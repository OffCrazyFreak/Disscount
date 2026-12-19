import type { QueryClient, QueryKey, Updater } from "@tanstack/react-query";

/** A change made on this device is not news from the server, so the query keeps the time of its last real fetch. */
export function editCachedData<T>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  update: Updater<T | undefined, T | undefined>,
) {
  const fetchedAt = queryClient.getQueryState(queryKey)?.dataUpdatedAt ?? 0;
  queryClient.setQueryData<T>(queryKey, update, { updatedAt: fetchedAt });
}
