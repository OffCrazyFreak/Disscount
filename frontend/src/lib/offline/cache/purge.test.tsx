import { act, renderHook, screen } from "@testing-library/react";
import { QueryClient, QueryObserver, useQuery } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import {
  markProductSearchSubmitted,
  useRecordProductSearch,
} from "@/components/custom/search/use-record-product-search";
import { purgeOfflineCache } from "@/lib/offline/cache/purge";
import {
  ANONYMOUS_IDENTITY,
  setCacheIdentity,
} from "@/lib/offline/cache/cache-identity";
import { removePersistedCacheFor } from "@/lib/offline/cache/persister";
import { renderWithProviders } from "@/test/render";
import { peekFormDraft, setFormDraft } from "@/utils/browser/storage/drafts";
import {
  mapRecentSearches,
  productRecentSearches,
} from "@/utils/browser/storage/recent-searches";
import {
  getWatchlistPriceSnapshot,
  setWatchlistPriceSnapshot,
} from "@/utils/browser/storage/watchlist";

// IndexedDB buckets have their own tests; this one covers the localStorage baseline.
vi.mock("@/lib/offline/cache/persister", () => ({
  removePersistedCacheFor: vi.fn(async () => {}),
}));
vi.mock("@/lib/offline/card-photos/card-photo-store", () => ({
  deleteForIdentity: vi.fn(async () => {}),
}));
vi.mock("@/lib/offline/card-photos/card-photo-outbox", () => ({
  deleteOutboxForIdentity: vi.fn(async () => {}),
}));
vi.mock("@/lib/api/digital-cards/last-used", () => ({
  deleteUsedQueueForIdentity: vi.fn(async () => {}),
}));

describe("purgeOfflineCache", () => {
  it("deletes every service worker cache but the build's precache and the map", async () => {
    const deleted: string[] = [];
    vi.stubGlobal("caches", {
      keys: async () => [
        "serwist-precache-v2-https://pingai.eu/",
        "pages",
        "pages-rsc",
        "pages-rsc-prefetch",
        "next-data",
        "cross-origin",
        "others",
        "cijene-api",
        "shopping-list-pages",
        "static-image-assets",
        "zxing-wasm",
        "map-tiles",
        "map-tiles-v2",
        "map-style",
        "map-assets",
      ],
      delete: async (name: string) => {
        deleted.push(name);
        return true;
      },
    });

    await purgeOfflineCache(new QueryClient(), "leaving");

    expect(deleted.sort()).toEqual([
      "cijene-api",
      "cross-origin",
      "map-tiles",
      "next-data",
      "others",
      "pages",
      "pages-rsc",
      "pages-rsc-prefetch",
      "shopping-list-pages",
      "static-image-assets",
      "zxing-wasm",
    ]);
  });

  it("forgets what the departing person searched for and opened", async () => {
    productRecentSearches.add("trudnički test");
    const queryClient = new QueryClient();
    queryClient.setQueryData(["cijene", "products", "search", "{}"], {
      products: [],
    });
    queryClient.setQueryData(["cijene", "product", "ean", "{}"], {});
    queryClient.setQueryData(["cijene", "chains"], []);

    await purgeOfflineCache(queryClient, "leaving");

    expect(localStorage.getItem("pingai_app")).not.toContain("trudnički");
    expect(
      queryClient
        .getQueryCache()
        .getAll()
        .map(({ queryKey }) => queryKey),
    ).toEqual([["cijene", "chains"]]);
  });

  it("forgets the places the departing person looked up on the map", async () => {
    mapRecentSearches.add("Ilica 1");

    await purgeOfflineCache(new QueryClient(), "leaving");

    expect(localStorage.getItem("pingai_app")).not.toContain("Ilica");
  });

  it("keeps a map search that was about to be saved from coming back", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    mapRecentSearches.addAfter("Ilica 1", 2_000);

    const purge = purgeOfflineCache(new QueryClient(), "leaving");
    await vi.runAllTimersAsync();
    await purge;
    vi.useRealTimers();

    expect(localStorage.getItem("pingai_app") ?? "").not.toContain("Ilica");
  });

  it("forgets a lookup still on screen once its page lets go", async () => {
    const key = ["cijene", "products", "search", "{}"];
    const queryClient = new QueryClient();
    queryClient.setQueryData(key, { products: [] });
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => ({ products: [] }),
      staleTime: Infinity,
    });
    const unsubscribe = observer.subscribe(() => {});

    await purgeOfflineCache(queryClient, "leaving");
    expect(queryClient.getQueryData(key)).toBeDefined();

    unsubscribe();

    expect(queryClient.getQueryData(key)).toBeUndefined();
  });

  it("does not record a search that lands after the session ended", async () => {
    markProductSearchSubmitted("kruh");

    await purgeOfflineCache(new QueryClient(), "leaving");
    renderHook(() => useRecordProductSearch("kruh", true));

    expect(localStorage.getItem("pingai_app")).not.toContain("kruh");
  });

  it("keeps a guest's searches when they sign in", async () => {
    productRecentSearches.add("kruh");
    const queryClient = new QueryClient();
    queryClient.setQueryData(["cijene", "products", "search", "{}"], {
      products: [],
    });

    await purgeOfflineCache(queryClient, ANONYMOUS_IDENTITY);

    expect(localStorage.getItem("pingai_app")).toContain("kruh");
    expect(queryClient.getQueryCache().getAll()).toHaveLength(1);
    productRecentSearches.clear();
  });

  it("deletes the departing account's watched-price baseline", async () => {
    const snapshot = { scope: "", prices: { "385": 99 } };
    setWatchlistPriceSnapshot("leaving", snapshot);
    setWatchlistPriceSnapshot("staying", snapshot);

    await purgeOfflineCache(new QueryClient(), "leaving");

    expect(getWatchlistPriceSnapshot("leaving")).toBeNull();
    expect(getWatchlistPriceSnapshot("staying")).toEqual(snapshot);
  });

  it("deletes the departing account's form drafts and keeps the next one's", async () => {
    setCacheIdentity("leaving");
    setFormDraft("settings", { username: "Review Shots" });
    setCacheIdentity("staying");
    setFormDraft("contact", { message: "Bok" });

    await purgeOfflineCache(new QueryClient(), "leaving");

    expect(localStorage.getItem("pingai_app")).not.toContain("Review Shots");
    expect(peekFormDraft("contact")?.values).toEqual({ message: "Bok" });
  });

  it("deletes drafts written before drafts carried an owner", async () => {
    localStorage.setItem(
      "pingai_app",
      JSON.stringify({
        formDrafts: {
          settings: {
            savedAt: Date.now(),
            values: { username: "Review Shots" },
          },
        },
      }),
    );

    await purgeOfflineCache(new QueryClient(), "leaving");

    expect(localStorage.getItem("pingai_app")).not.toContain("Review Shots");
  });

  it("never renders the departing account's data, and refetches what is on screen", async () => {
    const queryClient = new QueryClient();
    let account = "user-a";
    const rendered: string[] = [];
    function Profile() {
      const { data } = useQuery({
        queryKey: ["users", "me"],
        queryFn: async () => account,
      });
      rendered.push(data ?? "none");
      return <p>{data ?? "none"}</p>;
    }
    renderWithProviders(<Profile />, { queryClient });
    await screen.findByText("user-a");
    queryClient.setQueryData(["shopping-lists", "me"], ["list of user-a"]);

    account = "user-b";
    rendered.length = 0;
    await act(() => purgeOfflineCache(queryClient, "user-a"));

    expect(await screen.findByText("user-b")).toBeInTheDocument();
    expect(rendered).not.toContain("user-a");
    expect(queryClient.getQueryData(["shopping-lists", "me"])).toBeUndefined();
    expect(removePersistedCacheFor).toHaveBeenCalledWith("user-a");
  });

  it("keeps public price data", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["cijene", "chains"], ["konzum"]);

    await purgeOfflineCache(queryClient, "user-a");

    expect(queryClient.getQueryData(["cijene", "chains"])).toEqual(["konzum"]);
  });
});
