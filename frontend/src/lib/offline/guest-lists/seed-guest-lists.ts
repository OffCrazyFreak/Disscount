import type { QueryClient } from "@tanstack/react-query";

import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import { readGuestLists } from "@/lib/offline/guest-lists/guest-list-store";

/** Puts a guest's saved shared lists back after a restore, so an opened link shows offline, signed in or not. */
export async function seedGuestLists(queryClient: QueryClient) {
  for (const { list, lastOpenedAt } of await readGuestLists()) {
    const key = SHOPPING_LIST_QUERY_KEYS.byId(list.id);
    if (queryClient.getQueryData(key) !== undefined) continue;

    queryClient.setQueryData(key, list, { updatedAt: lastOpenedAt });
  }
}
