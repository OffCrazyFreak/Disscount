import type { Query, QueryClient } from "@tanstack/react-query";

import { deleteUsedQueueForIdentity } from "@/lib/api/digital-cards/last-used";
import { ANONYMOUS_IDENTITY } from "@/lib/offline/cache/cache-identity";
import { forgetSubmittedProductSearch } from "@/components/custom/search/product/use-record-product-search";
import { trackPurge } from "@/lib/offline/cache/purge-gate";
import { deleteForIdentity } from "@/lib/offline/card-photos/card-photo-store";
import { deleteOutboxForIdentity } from "@/lib/offline/card-photos/card-photo-outbox";
import { removePersistedCacheFor } from "@/lib/offline/cache/persister";
import { removeFormDraftsFor } from "@/utils/browser/storage/drafts";
import {
  mapRecentSearches,
  productRecentSearches,
} from "@/utils/browser/storage/recent-searches";
import { setAppStorage } from "@/utils/browser/storage/core";
import { MAP_CACHE_NAMES } from "@/lib/pwa/caching/map-cache-keys";
import { isStoredPagesCache } from "@/lib/pwa/stored-pages-keys";

// Public data is identical logged in or out, so it survives logout.
const PUBLIC_QUERY_ROOT = "cijene";

// The precache holds only build output; every runtime cache's keys name what the person opened.
const PRECACHE_PREFIX = "serwist-precache";

// Map squares hold nothing personal and the owner chose to keep them through sign-out.
const KEPT_CACHE_NAMES = new Set(MAP_CACHE_NAMES);

function isUserSpecific(query: Query): boolean {
  return query.queryKey[0] !== PUBLIC_QUERY_ROOT;
}

// Public data, but its keys say what this person searched, opened and priced, and suggestions read them back.
function isProductLookup(query: Query): boolean {
  const [root, kind] = query.queryKey;
  return (
    root === PUBLIC_QUERY_ROOT &&
    (kind === "products" || kind === "product" || kind === "prices")
  );
}

/** A lookup still on screen stays until its page lets go, then goes like the rest. */
function removeOnceUnobserved(queryClient: QueryClient, lookups: Query[]) {
  if (!lookups.length) return;

  const cache = queryClient.getQueryCache();
  const waiting = new Set(lookups);
  const unsubscribe = cache.subscribe((event) => {
    if (event.type !== "observerRemoved" || !waiting.has(event.query)) return;
    if (event.query.isActive()) return;

    waiting.delete(event.query);
    cache.remove(event.query);
    if (!waiting.size) unsubscribe();
  });
}

/** Cache Storage is not identity-scoped and nothing else here ever deletes from it. */
async function purgeServiceWorkerCaches() {
  if (typeof caches === "undefined") return;

  const names = await caches.keys();

  await Promise.all(
    names
      .filter(
        (name) =>
          !name.startsWith(PRECACHE_PREFIX) &&
          !KEPT_CACHE_NAMES.has(name) &&
          !isStoredPagesCache(name),
      )
      .map((name) => caches.delete(name)),
  );
}

/** @param identity Named, because the caller switches identity before the delete runs. */
export function purgeOfflineCache(
  queryClient: QueryClient,
  identity: string,
): Promise<void> {
  const purge = runPurge(queryClient, identity);
  // Writes wait on it, so a fast re-login is not wiped by the purge of the previous run.
  trackPurge(purge);
  return purge;
}

async function runPurge(queryClient: QueryClient, identity: string) {
  // A guest signing in is still the same person, so what they searched stays.
  const wasSignedIn = identity !== ANONYMOUS_IDENTITY;

  // Cancel in-flight work first so a late-resolving request can't repopulate what we clear.
  await queryClient.cancelQueries({ predicate: isUserSpecific });

  // A removed query still on screen is never refetched, so reset clears its data and refetches with the new pin.
  void queryClient.resetQueries({
    predicate: (query) => isUserSpecific(query) && query.isActive(),
  });
  queryClient.removeQueries({
    predicate: (query) =>
      (isUserSpecific(query) || (wasSignedIn && isProductLookup(query))) &&
      !query.isActive(),
  });
  if (wasSignedIn) {
    removeOnceUnobserved(
      queryClient,
      queryClient.getQueryCache().findAll({
        predicate: (query) => isProductLookup(query) && query.isActive(),
      }),
    );
  }
  queryClient.getMutationCache().clear();

  // allSettled so one failing delete cannot leave the departing account's data in the buckets it did not reach.
  const results = await Promise.allSettled([
    removePersistedCacheFor(identity),
    deleteForIdentity(identity),
    deleteOutboxForIdentity(identity),
    deleteUsedQueueForIdentity(identity),
    purgeServiceWorkerCaches(),
    // Written by the app until 2026-12, and it lists every watched EAN.
    Promise.resolve().then(() =>
      setAppStorage({
        watchlistPriceSnapshots: undefined,
        lastPushOpenedOn: undefined,
      }),
    ),
    Promise.resolve().then(() => removeFormDraftsFor(identity)),
    Promise.resolve().then(() => {
      if (!wasSignedIn) return;
      productRecentSearches.clear();
      // A map search can be a home address.
      mapRecentSearches.clear();
      forgetSubmittedProductSearch();
    }),
  ]);

  // Never let a failed purge block logout / auth-loss handling.
  for (const result of results) {
    if (result.status === "rejected") {
      console.error(
        "Failed to clear the persisted offline cache",
        result.reason,
      );
    }
  }
}
