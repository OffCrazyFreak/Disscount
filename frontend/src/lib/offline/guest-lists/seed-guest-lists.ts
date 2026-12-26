import type { Query, QueryClient } from "@tanstack/react-query";

import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import { readGuestLists } from "@/lib/offline/guest-lists/guest-list-store";

// A hung IndexedDB must not keep the app on its restore spinner.
const SEED_TIMEOUT_MS = 2_000;

// Seeded copies follow the guest store's limits, so no account snapshot keeps them past those.
const seededAt = new Map<string, number>();

export function isSeededGuestCopy(query: Query): boolean {
  const [root, id] = query.queryKey;

  return (
    root === "shoppingLists" &&
    typeof id === "string" &&
    seededAt.get(id) === query.state.dataUpdatedAt
  );
}

async function seed(queryClient: QueryClient) {
  for (const { list, lastOpenedAt } of await readGuestLists()) {
    const key = SHOPPING_LIST_QUERY_KEYS.byId(list.id);
    if (queryClient.getQueryData(key) !== undefined) continue;

    // Marked first, so a snapshot taken while the cache notifies already leaves the guest copy out.
    seededAt.set(list.id, lastOpenedAt);
    queryClient.setQueryData(key, list, { updatedAt: lastOpenedAt });
  }
}

/** Puts a guest's saved shared lists back after a restore, so an opened link shows offline, signed in or not. */
export function seedGuestLists(queryClient: QueryClient): Promise<void> {
  return Promise.race([
    seed(queryClient),
    new Promise<void>((resolve) => setTimeout(resolve, SEED_TIMEOUT_MS)),
  ]);
}
