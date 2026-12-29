import { FAVORITE_STORE_QUERY_KEYS } from "@/lib/api/favorite-stores/keys";
import { withBrowserSentry } from "@/lib/sentry/browser/browser-sentry";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  type DehydratedState,
  type Query,
  type QueryClient,
} from "@tanstack/react-query";
import type {
  PersistedClient,
  Persister,
  PersistQueryClientOptions,
} from "@tanstack/react-query-persist-client";
import { get, set, del, delMany, keys } from "idb-keyval";

import { untilIdleOrHidden } from "@/utils/browser/when-idle";
import {
  ANONYMOUS_IDENTITY,
  getCacheIdentity,
  scopedCacheKey,
} from "@/lib/offline/cache/cache-identity";
import { shouldPersistQuery } from "@/lib/offline/cache/cached-query-keys";
import { slimSavedProductPrices } from "@/lib/offline/cache/slim-product-prices";
import { isSeededGuestCopy } from "@/lib/offline/guest-lists/seed-guest-lists";
import {
  canWriteAfterPurges,
  currentPurgeGeneration,
} from "@/lib/offline/cache/purge-gate";
import {
  isLegacyCardWrite,
  shouldPersistMutation,
} from "@/lib/offline/queue/migrate-card-mutations";

const IDB_CACHE_KEY = "pingai-react-query-cache";

// Bumping discards queued card writes too, so a version 3 snapshot is migrated below instead of dropped.
const CACHE_BUSTER = "4";

// Version 3 still holds list and watchlist changes queued as paused writes without device ids.
const LIST_QUEUE_BUSTER = "3";

// Key resolved per call, so an identity change takes effect without rebuilding this.
const indexedDbStorage = {
  getItem: async (key: string) =>
    (await get<string>(scopedCacheKey(key))) ?? null,
  setItem: (key: string, value: string) => set(scopedCacheKey(key), value),
  removeItem: (key: string) => del(scopedCacheKey(key)),
};

// Tagged at dehydration because the throttle can hold it past a purge, when the key would name whoever signed in next.
const snapshotGeneration = new WeakMap<PersistedClient, number>();

// A save that waited for an idle moment writes this one, or it would put older data over a newer save.
let newestSnapshot: PersistedClient | undefined;

async function serializeUnlessPurged(client: PersistedClient) {
  const captured = snapshotGeneration.get(client);
  // Throwing is how a save is skipped: the persister drops a failed save when no retry is set.
  if (captured === undefined || !(await canWriteAfterPurges(captured))) {
    throw new Error("Snapshot predates a purge of the offline cache");
  }

  return JSON.stringify(client);
}

const throttledPersister = createAsyncStoragePersister({
  storage: indexedDbStorage,
  key: IDB_CACHE_KEY,
  // Turning the cache into text blocks a phone for a tenth of a second, so it stays out of the way of an opening page.
  serialize: async (client) => {
    await untilIdleOrHidden();
    return serializeUnlessPurged(newestSnapshot ?? client);
  },
});

/** Only paused mutations resume, and an unpaused pending one blocks later card writes in its scope. */
function withInFlightWritesPaused(client: PersistedClient): PersistedClient {
  const mutations = client.clientState.mutations.map((mutation) =>
    mutation.state.status === "pending" && !mutation.state.isPaused
      ? { ...mutation, state: { ...mutation.state, isPaused: true } }
      : mutation,
  );

  return { ...client, clientState: { ...client.clientState, mutations } };
}

// Restore skips the schema, so a snapshot without this marker may still hold text or zero prices.
const PRICE_SHAPE = "positive-numbers";

const PRICED_CIJENE_QUERIES = new Set(["product", "products", "prices"]);

type MarkedClient = PersistedClient & { priceShape?: string };

function isPricedCijeneQuery(queryKey: readonly unknown[]): boolean {
  return (
    queryKey[0] === "cijene" && PRICED_CIJENE_QUERIES.has(String(queryKey[1]))
  );
}

/** Public prices refetch online, while queued writes would be lost for good, so only the prices go. */
function withoutTextPrices(client: PersistedClient): PersistedClient {
  if ((client as MarkedClient).priceShape === PRICE_SHAPE) return client;

  const queries = client.clientState.queries.filter(
    (query) => !isPricedCijeneQuery(query.queryKey),
  );

  return { ...client, clientState: { ...client.clientState, queries } };
}

// Their saved data still shows the retired writes as done, so it goes with them and refetches.
const RETIRED_WRITE_ROOTS = new Set([
  "shoppingLists",
  "shoppingListItems",
  "watchlist",
]);

/** Drops only the retired list writes, so a card saved offline before the upgrade is still sent. */
function withoutRetiredListWrites(client: PersistedClient): PersistedClient {
  if (client.buster !== LIST_QUEUE_BUSTER) return client;

  const mutations = client.clientState.mutations.filter((mutation) =>
    isLegacyCardWrite(mutation.mutationKey),
  );
  const queries = client.clientState.queries.filter(
    (query) => !RETIRED_WRITE_ROOTS.has(String(query.queryKey[0])),
  );

  return {
    ...client,
    buster: CACHE_BUSTER,
    clientState: { mutations, queries },
  };
}

// A signed-out visitor's lists are shared ones, kept by the guest list store with its own limits instead.
function isGuestList(query: Query): boolean {
  return (
    isSeededGuestCopy(query) ||
    (getCacheIdentity() === ANONYMOUS_IDENTITY &&
      query.queryKey[0] === "shoppingLists")
  );
}

// The store data saved for offline use; product prices are not, so their screens never restore as an error.
const OFFLINE_STORE_DATA = new Set([
  "store-directory",
  "store-hours",
  "chains",
]);

function isOfflineStoreData(queryKey: readonly unknown[]): boolean {
  return (
    queryKey[0] === "cijene" &&
    queryKey.length === 2 &&
    OFFLINE_STORE_DATA.has(String(queryKey[1]))
  );
}

// Saved searches, their filters and the rebuild they compare against, whose refetch a weak signal can fail.
function isSearchData(queryKey: readonly unknown[]): boolean {
  return (
    queryKey[0] === "cijene" &&
    (queryKey[1] === "search-version" ||
      (queryKey[1] === "products" &&
        (queryKey[2] === "search-pages" || queryKey[2] === "search-facets")))
  );
}

function hasLastGoodCopy(queryKey: readonly unknown[]): boolean {
  return (
    isOfflineStoreData(queryKey) ||
    isSearchData(queryKey) ||
    queryKey[0] === FAVORITE_STORE_QUERY_KEYS.all[0]
  );
}

// A refresh that failed on a weak signal keeps the last good copy instead of dropping it from the snapshot.
function keepsLastGoodCopy(query: Query): boolean {
  return (
    hasLastGoodCopy(query.queryKey) &&
    query.state.status === "error" &&
    query.state.data !== undefined
  );
}

/** Restored as the success it last was, so no screen opens on the failed refresh's error. */
function asLastGoodCopy(query: DehydratedState["queries"][number]) {
  if (!hasLastGoodCopy(query.queryKey) || query.state.status !== "error") {
    return query;
  }

  return {
    ...query,
    state: { ...query.state, status: "success" as const, error: null },
  };
}

function toSavedClient(client: PersistedClient): MarkedClient {
  const paused = withInFlightWritesPaused(client);
  const resumable: MarkedClient = {
    ...paused,
    clientState: {
      ...paused.clientState,
      queries: slimSavedProductPrices(
        paused.clientState.queries.map(asLastGoodCopy),
      ),
    },
    priceShape: PRICE_SHAPE,
  };
  snapshotGeneration.set(resumable, currentPurgeGeneration());
  newestSnapshot = resumable;
  return resumable;
}

const offlinePersister: Persister = {
  ...throttledPersister,

  persistClient: (client) =>
    throttledPersister.persistClient(toSavedClient(client)),

  restoreClient: async () => {
    try {
      const client = await throttledPersister.restoreClient();
      return client && withoutTextPrices(withoutRetiredListWrites(client));
    } catch (error) {
      // React Query then deletes the saved copy and hands onError no error, so this is the only place to see why.
      withBrowserSentry((sentry) =>
        sentry.captureException(error, { tags: { offlineCache: "restore" } }),
      );
      throw error;
    }
  },
};

/** `offlinePersister.removeClient()` resolves its key late, deleting the arriving account's cache. */
export function removePersistedCacheFor(identity: string): Promise<void> {
  return del(scopedCacheKey(IDB_CACHE_KEY, identity));
}

function isSnapshotKey(key: IDBValidKey): key is string {
  return (
    typeof key === "string" &&
    (key === IDB_CACHE_KEY || key.startsWith(`${IDB_CACHE_KEY}:`))
  );
}

/** The unscoped key predates per-account snapshots, and a key left by a failed purge holds another account's data. */
export async function deleteOrphanedSnapshots(): Promise<void> {
  const stored = await keys();

  // Read after the await, so an account that signed in meanwhile keeps its snapshot.
  const kept = new Set([
    scopedCacheKey(IDB_CACHE_KEY),
    scopedCacheKey(IDB_CACHE_KEY, ANONYMOUS_IDENTITY),
  ]);
  const orphaned = stored.filter((key) => isSnapshotKey(key) && !kept.has(key));

  if (orphaned.length) await delMany(orphaned);
}

/** Skips the throttle, so a reload right after queued writes finish cannot restore and resend them. */
export async function saveCacheNow(queryClient: QueryClient): Promise<void> {
  const saved = toSavedClient({
    buster: CACHE_BUSTER,
    timestamp: Date.now(),
    clientState: dehydrate(queryClient, persistOptions.dehydrateOptions),
  });

  await indexedDbStorage.setItem(
    IDB_CACHE_KEY,
    await serializeUnlessPurged(saved),
  );
}

export const persistOptions: Omit<PersistQueryClientOptions, "queryClient"> = {
  persister: offlinePersister,
  // Never expires, so an old wallet still opens at the till; an identity change purges.
  maxAge: Infinity,
  buster: CACHE_BUSTER,
  dehydrateOptions: {
    shouldDehydrateQuery: (query) =>
      (defaultShouldDehydrateQuery(query) || keepsLastGoodCopy(query)) &&
      !isGuestList(query) &&
      shouldPersistQuery(query.queryKey),
    // Changes wait in the offline queue; only card writes from an older version stay until they move there.
    shouldDehydrateMutation: shouldPersistMutation,
  },
};
