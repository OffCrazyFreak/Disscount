import { QueryClient } from "@tanstack/react-query";
import { persistQueryClientRestore } from "@tanstack/react-query-persist-client";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { trackPurge } from "@/lib/offline/cache/purge-gate";

const db = new Map<string, unknown>();
let identity = "alice";
let idleWait = Promise.resolve();

vi.mock("idb-keyval", () => ({
  get: async (key: string) => db.get(key),
  set: async (key: string, value: unknown) => void db.set(key, value),
  del: async (key: string) => void db.delete(key),
  keys: async () => [...db.keys()],
  delMany: async (keys: string[]) => keys.forEach((key) => db.delete(key)),
}));
vi.mock("@/utils/browser/when-idle", () => ({
  untilIdleOrHidden: () => idleWait,
}));
vi.mock("@/lib/offline/cache/cache-identity", () => ({
  ANONYMOUS_IDENTITY: "anon",
  getCacheIdentity: () => identity,
  scopedCacheKey: (base: string, explicit?: string) =>
    `${base}:${explicit ?? identity}`,
}));

const { deleteOrphanedSnapshots, persistOptions, saveCacheNow } =
  await import("@/lib/offline/cache/persister");

const CACHE_KEY = "pingai-react-query-cache";

function startPurge() {
  let release = () => undefined as void;
  trackPurge(new Promise<void>((resolve) => (release = resolve)));
  return release;
}

function persistSnapshot(timestamp = 0) {
  void persistOptions.persister.persistClient({
    timestamp,
    buster: "",
    clientState: { queries: [], mutations: [] },
  });
}

describe("persisted cache writes", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    await vi.runAllTimersAsync();
    identity = "alice";

    // One save goes through, so the next waits out the throttle the way a save just before a sign out does.
    persistSnapshot();
    await vi.advanceTimersByTimeAsync(0);
    db.clear();
  });

  it("drops a snapshot taken before a purge of the same account", async () => {
    persistSnapshot();
    const release = startPurge();

    release();
    await vi.runAllTimersAsync();

    expect([...db.keys()]).toEqual([]);
  });

  it("drops a snapshot of the old account instead of writing it under the new key", async () => {
    persistSnapshot();
    const release = startPurge();
    identity = "bob";

    release();
    await vi.runAllTimersAsync();

    expect([...db.keys()]).toEqual([]);
  });

  it("drops a snapshot purged while it waited for the page to be idle", async () => {
    let becomeIdle = () => undefined as void;
    idleWait = new Promise<void>((resolve) => (becomeIdle = resolve));
    onTestFinished(() => void (idleWait = Promise.resolve()));

    persistSnapshot();
    await vi.runAllTimersAsync();
    const release = startPurge();
    release();
    becomeIdle();
    await vi.runAllTimersAsync();

    expect([...db.keys()]).toEqual([]);
  });

  it("writes the newest data when a save waited for the page to be idle", async () => {
    let becomeIdle = () => undefined as void;
    idleWait = new Promise<void>((resolve) => (becomeIdle = resolve));
    onTestFinished(() => void (idleWait = Promise.resolve()));

    persistSnapshot(1);
    await vi.advanceTimersByTimeAsync(5000);
    persistSnapshot(2);
    becomeIdle();
    await vi.advanceTimersByTimeAsync(0);

    expect(String(db.get(`${CACHE_KEY}:alice`))).toContain('"timestamp":2');
    await vi.runAllTimersAsync();
  });

  it("writes a snapshot taken after the purge started once it settles", async () => {
    const release = startPurge();
    identity = "bob";
    persistSnapshot();
    await vi.runAllTimersAsync();
    expect([...db.keys()]).toEqual([]);

    release();
    await vi.runAllTimersAsync();

    expect([...db.keys()]).toEqual([`${CACHE_KEY}:bob`]);
  });
});

describe("persisted cache age", () => {
  it("restores a wallet last saved a month ago", async () => {
    vi.useRealTimers();
    identity = "alice";
    const cards = [{ id: "card-1" }];
    db.set(
      `${CACHE_KEY}:alice`,
      JSON.stringify({
        timestamp: Date.now() - 30 * 24 * 60 * 60 * 1000,
        buster: persistOptions.buster,
        clientState: {
          mutations: [],
          queries: [
            {
              queryKey: ["digitalCards", "v2", "me"],
              queryHash: '["digitalCards","v2","me"]',
              state: { data: cards, status: "success", dataUpdatedAt: 1 },
            },
          ],
        },
      }),
    );
    const queryClient = new QueryClient();

    await persistQueryClientRestore({ queryClient, ...persistOptions });

    expect(queryClient.getQueryData(["digitalCards", "v2", "me"])).toEqual(
      cards,
    );
  });
});

describe("persisted prices", () => {
  const product = {
    queryKey: ["cijene", "product", "ean", '{"ean":"1"}'],
    queryHash: '["cijene","product","ean","{\\"ean\\":\\"1\\"}"]',
    state: { data: { ean: "1" }, status: "success", dataUpdatedAt: 1 },
  };
  const storeDirectory = {
    queryKey: ["cijene", "store-directory"],
    queryHash: '["cijene","store-directory"]',
    state: { data: [], status: "success", dataUpdatedAt: 1 },
  };
  const queuedWrite = {
    mutationKey: ["shoppingListItems", "update"],
    state: {
      status: "pending",
      isPaused: true,
      variables: { id: "item-1" },
      data: undefined,
      error: null,
      failureCount: 0,
      failureReason: null,
      submittedAt: 1,
      context: undefined,
    },
  };

  async function restoreSnapshot(marker: Record<string, string>) {
    vi.useRealTimers();
    identity = "alice";
    db.set(
      `${CACHE_KEY}:alice`,
      JSON.stringify({
        timestamp: Date.now(),
        buster: persistOptions.buster,
        ...marker,
        clientState: {
          queries: [product, storeDirectory],
          mutations: [queuedWrite],
        },
      }),
    );
    const queryClient = new QueryClient();

    await persistQueryClientRestore({ queryClient, ...persistOptions });

    return queryClient;
  }

  it("drops prices from a snapshot saved before prices were numbers, keeping queued writes", async () => {
    const queryClient = await restoreSnapshot({});

    expect(queryClient.getQueryData(product.queryKey)).toBeUndefined();
    expect(queryClient.getQueryData(storeDirectory.queryKey)).toEqual([]);
    expect(queryClient.getMutationCache().getAll()).toHaveLength(1);
  });

  it("drops prices from a snapshot saved before zero prices were dropped", async () => {
    const queryClient = await restoreSnapshot({ priceShape: "numbers" });

    expect(queryClient.getQueryData(product.queryKey)).toBeUndefined();
    expect(queryClient.getMutationCache().getAll()).toHaveLength(1);
  });

  it("keeps prices from a snapshot saved with positive numeric prices", async () => {
    const queryClient = await restoreSnapshot({
      priceShape: "positive-numbers",
    });

    expect(queryClient.getQueryData(product.queryKey)).toEqual({ ean: "1" });
  });
});

describe("snapshots left behind", () => {
  it("keeps only the current account's and the anonymous snapshot", async () => {
    identity = "alice";
    db.clear();
    for (const key of [
      CACHE_KEY,
      `${CACHE_KEY}:alice`,
      `${CACHE_KEY}:anon`,
      `${CACHE_KEY}:bob`,
      "pingai-unrelated",
    ]) {
      db.set(key, "{}");
    }

    await deleteOrphanedSnapshots();

    expect([...db.keys()].sort()).toEqual(
      [`${CACHE_KEY}:alice`, `${CACHE_KEY}:anon`, "pingai-unrelated"].sort(),
    );
  });
});

describe("saving right away", () => {
  it("writes the finished state at once, without waiting out the throttle", async () => {
    vi.useRealTimers();
    identity = "alice";
    db.clear();
    const queryClient = new QueryClient();
    queryClient.setQueryData(["shoppingLists", "me"], [{ id: "list" }]);

    await saveCacheNow(queryClient);

    const saved = JSON.parse(String(db.get(`${CACHE_KEY}:alice`)));
    expect(saved.clientState.mutations).toEqual([]);
    expect(saved.clientState.queries[0].queryKey).toEqual([
      "shoppingLists",
      "me",
    ]);
  });
});

describe("a store list whose refresh failed", () => {
  it("is saved as the success it last was, so the map never opens on the error", async () => {
    vi.useRealTimers();
    identity = "alice";
    db.clear();
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const key = ["cijene", "store-directory"];
    queryClient.setQueryData(key, { stores: [] });
    await queryClient
      .fetchQuery({
        queryKey: key,
        queryFn: () => Promise.reject(new Error("weak signal")),
        staleTime: 0,
      })
      .catch(() => undefined);

    await saveCacheNow(queryClient);

    const saved = JSON.parse(String(db.get(`${CACHE_KEY}:alice`)));
    expect(saved.clientState.queries[0].state).toMatchObject({
      status: "success",
      error: null,
      data: { stores: [] },
    });
  });
});

describe("upgrading from cache version 3", () => {
  function pausedWrite(mutationKey: string[]) {
    return {
      mutationKey,
      state: {
        status: "pending",
        isPaused: true,
        variables: { id: "1" },
        data: undefined,
        error: null,
        failureCount: 0,
        failureReason: null,
        submittedAt: 1,
        context: undefined,
      },
    };
  }

  it("keeps a card saved offline and drops the list changes the old app queued", async () => {
    vi.useRealTimers();
    identity = "alice";
    db.set(
      `${CACHE_KEY}:alice`,
      JSON.stringify({
        timestamp: Date.now(),
        buster: "3",
        priceShape: "positive-numbers",
        clientState: {
          queries: [
            {
              queryKey: ["shoppingLists", "me"],
              queryHash: '["shoppingLists","me"]',
              state: { data: [], status: "success", dataUpdatedAt: 1 },
            },
            {
              queryKey: ["digitalCards", "me"],
              queryHash: '["digitalCards","me"]',
              state: { data: [], status: "success", dataUpdatedAt: 1 },
            },
          ],
          mutations: [
            pausedWrite(["digitalCards", "save"]),
            pausedWrite(["shoppingListItems", "update"]),
          ],
        },
      }),
    );
    const queryClient = new QueryClient();

    await persistQueryClientRestore({ queryClient, ...persistOptions });

    expect(
      queryClient
        .getMutationCache()
        .getAll()
        .map((mutation) => mutation.options.mutationKey),
    ).toEqual([["digitalCards", "save"]]);
    // The saved lists showed the dropped writes as done; the cards stay.
    expect(queryClient.getQueryData(["shoppingLists", "me"])).toBeUndefined();
    expect(queryClient.getQueryData(["digitalCards", "me"])).toEqual([]);
  });
});

describe("a signed-out visitor's shared lists", () => {
  it("stay out of the snapshot, since the guest list store keeps them with its own limits", async () => {
    vi.useRealTimers();
    identity = "anon";
    onTestFinished(() => {});
    db.clear();
    const queryClient = new QueryClient();
    queryClient.setQueryData(["shoppingLists", "shared"], { id: "shared" });
    queryClient.setQueryData(["cijene", "chains"], { chains: [] });

    await saveCacheNow(queryClient);

    const saved = JSON.parse(String(db.get(`${CACHE_KEY}:anon`)));
    expect(
      saved.clientState.queries.map((q: { queryKey: unknown }) => q.queryKey),
    ).toEqual([["cijene", "chains"]]);
    identity = "alice";
  });
});

describe("persistOptions.dehydrateOptions", () => {
  async function failRefresh(queryKey: readonly unknown[]) {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(queryKey, { saved: true });
    await queryClient
      .fetchQuery({
        queryKey,
        queryFn: () => Promise.reject(new Error("weak signal")),
        staleTime: 0,
      })
      .catch(() => undefined);

    return queryClient.getQueryCache().find({ queryKey })!;
  }

  it("keeps the last good store list when a refresh fails", async () => {
    const query = await failRefresh(["cijene", "store-directory"]);

    expect(query.state.status).toBe("error");
    expect(persistOptions.dehydrateOptions?.shouldDehydrateQuery?.(query)).toBe(
      true,
    );
  });

  it("keeps a saved search and the rebuild it came from when their refresh after an import fails", async () => {
    const pages = await failRefresh([
      "cijene",
      "products",
      "search-pages",
      "{}",
    ]);
    const facets = await failRefresh([
      "cijene",
      "products",
      "search-facets",
      "{}",
    ]);
    const version = await failRefresh(["cijene", "search-version"]);

    expect(persistOptions.dehydrateOptions?.shouldDehydrateQuery?.(pages)).toBe(
      true,
    );
    expect(
      persistOptions.dehydrateOptions?.shouldDehydrateQuery?.(facets),
    ).toBe(true);
    expect(
      persistOptions.dehydrateOptions?.shouldDehydrateQuery?.(version),
    ).toBe(true);
  });

  it("drops a failed product price refresh, so the product never restores as an error", async () => {
    const query = await failRefresh(["cijene", "prices", "product", "1"]);

    expect(persistOptions.dehydrateOptions?.shouldDehydrateQuery?.(query)).toBe(
      false,
    );
  });

  it("still drops a failed account query, so a revoked list leaves the snapshot", async () => {
    const query = await failRefresh(["shoppingLists", "a-list"]);

    expect(persistOptions.dehydrateOptions?.shouldDehydrateQuery?.(query)).toBe(
      false,
    );
  });
});
