import { QueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { afterEach, describe, expect, it } from "vitest";

import { DIGITAL_CARD_QUERY_KEYS } from "@/lib/api/digital-cards/keys";
import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import type { ShoppingListDto } from "@/lib/api/types";
import { setCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { prefetchOwnData } from "@/lib/offline/prefetch/prefetch-own-data";
import { server } from "@/test/msw-server";

const ACCOUNT_ID = "0b6f3c2e-8a41-4d5e-9f27-3c1a7e5b9d04";

afterEach(() => setCacheIdentity(null));

function makeList(id: string, title: string): ShoppingListDto {
  return {
    id,
    title,
    ownerId: ACCOUNT_ID,
    linkAccess: "NONE",
    myAccess: "OWNER",
    updatedAt: "2026-12-01T10:00:00",
    createdAt: "2026-12-01T09:00:00",
    items: [],
  };
}

const WEEKLY = makeList(
  "5b0e6c1a-7d2f-4e8a-9c3b-1f4d6a8e2c70",
  "Tjedna kupnja",
);
const PARTY = makeList("9d2a4f6b-1c3e-4a5b-8d7c-2e9f0a1b3c4d", "Rođendan");

function serveOwnData(onListsRequest: () => void = () => undefined) {
  const requested = { lists: 0, cards: 0 };
  server.use(
    http.get("*/api/shopping-lists/me", () => {
      requested.lists += 1;
      onListsRequest();
      return HttpResponse.json([WEEKLY, PARTY]);
    }),
    http.get("*/api/digital-cards/me", () => {
      requested.cards += 1;
      return HttpResponse.json([]);
    }),
  );
  return requested;
}

describe("prefetchOwnData", () => {
  it("saves a signed-in person's lists, every list's page and the cards", async () => {
    setCacheIdentity(ACCOUNT_ID);
    serveOwnData();
    const queryClient = new QueryClient();

    await prefetchOwnData(queryClient);

    expect(queryClient.getQueryData(SHOPPING_LIST_QUERY_KEYS.me)).toEqual([
      WEEKLY,
      PARTY,
    ]);
    expect(
      queryClient.getQueryData(SHOPPING_LIST_QUERY_KEYS.byId(PARTY.id)),
    ).toEqual(PARTY);
    expect(queryClient.getQueryData(DIGITAL_CARD_QUERY_KEYS.me)).toEqual([]);
  });

  it("keeps a list page saved after the index arrived", async () => {
    setCacheIdentity(ACCOUNT_ID);
    serveOwnData();
    const queryClient = new QueryClient();
    const opened = { ...WEEKLY, title: "Tjedna kupnja i mlijeko" };
    queryClient.setQueryData(SHOPPING_LIST_QUERY_KEYS.byId(WEEKLY.id), opened, {
      updatedAt: Date.now() + 60_000,
    });

    await prefetchOwnData(queryClient);

    expect(
      queryClient.getQueryData(SHOPPING_LIST_QUERY_KEYS.byId(WEEKLY.id)),
    ).toEqual(opened);
    expect(
      queryClient.getQueryData(SHOPPING_LIST_QUERY_KEYS.byId(PARTY.id)),
    ).toEqual(PARTY);
  });

  it("replaces a list page saved before the index, so edits from another device show offline", async () => {
    setCacheIdentity(ACCOUNT_ID);
    serveOwnData();
    const queryClient = new QueryClient();
    const lastWeek = { ...WEEKLY, title: "Stara tjedna kupnja" };
    queryClient.setQueryData(
      SHOPPING_LIST_QUERY_KEYS.byId(WEEKLY.id),
      lastWeek,
      { updatedAt: Date.now() - 7 * 24 * 60 * 60_000 },
    );

    await prefetchOwnData(queryClient);

    expect(
      queryClient.getQueryData(SHOPPING_LIST_QUERY_KEYS.byId(WEEKLY.id)),
    ).toEqual(WEEKLY);
  });

  it("keeps a newer list page when only a local edit moved the index's time", async () => {
    setCacheIdentity(ACCOUNT_ID);
    const requested = serveOwnData();
    const queryClient = new QueryClient();
    const polled = { ...PARTY, title: "Rođendan i torta" };
    queryClient.setQueryData(SHOPPING_LIST_QUERY_KEYS.byId(PARTY.id), polled, {
      updatedAt: Date.now() - 60_000,
    });
    // The index answer is older than the page, but an edit to another list just stamped it.
    queryClient.setQueryData(SHOPPING_LIST_QUERY_KEYS.me, [WEEKLY, PARTY]);

    await prefetchOwnData(queryClient);

    expect(requested.lists).toBe(0);
    expect(
      queryClient.getQueryData(SHOPPING_LIST_QUERY_KEYS.byId(PARTY.id)),
    ).toEqual(polled);
  });

  it("leaves the cards alone while a card write waits to be sent", async () => {
    setCacheIdentity(ACCOUNT_ID);
    const requested = serveOwnData();
    const queryClient = new QueryClient();
    queryClient
      .getMutationCache()
      .build(queryClient, {
        mutationKey: ["digitalCards", "save"],
        mutationFn: () => new Promise(() => undefined),
      })
      .execute(undefined)
      .catch(() => undefined);

    await prefetchOwnData(queryClient);

    expect(requested.cards).toBe(0);
    expect(requested.lists).toBe(1);
  });

  it("keeps an older saved list page when the list refresh fails", async () => {
    setCacheIdentity(ACCOUNT_ID);
    server.use(
      http.get("*/api/shopping-lists/me", () =>
        HttpResponse.json({}, { status: 500 }),
      ),
      http.get("*/api/digital-cards/me", () => HttpResponse.json([])),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const lastWeek = Date.now() - 7 * 24 * 60 * 60_000;
    const opened = { ...WEEKLY, title: "Tjedna kupnja i mlijeko" };
    queryClient.setQueryData(SHOPPING_LIST_QUERY_KEYS.me, [WEEKLY], {
      updatedAt: lastWeek,
    });
    queryClient.setQueryData(SHOPPING_LIST_QUERY_KEYS.byId(WEEKLY.id), opened, {
      updatedAt: lastWeek + 60_000,
    });

    await prefetchOwnData(queryClient);

    expect(
      queryClient.getQueryData(SHOPPING_LIST_QUERY_KEYS.byId(WEEKLY.id)),
    ).toEqual(opened);
  });

  it("marks a page filled from an index it did not fetch as stale", async () => {
    setCacheIdentity(ACCOUNT_ID);
    serveOwnData();
    const queryClient = new QueryClient();
    queryClient.setQueryData(SHOPPING_LIST_QUERY_KEYS.me, [WEEKLY, PARTY]);

    await prefetchOwnData(queryClient);

    const page = queryClient.getQueryState(
      SHOPPING_LIST_QUERY_KEYS.byId(PARTY.id),
    );
    expect(page?.data).toEqual(PARTY);
    expect(page?.isInvalidated).toBe(true);
  });

  it("downloads nothing for a guest", async () => {
    const requested = serveOwnData();
    const queryClient = new QueryClient();

    await prefetchOwnData(queryClient);

    expect(requested).toEqual({ lists: 0, cards: 0 });
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });

  it("fills no list page when the account signs out while the lists load", async () => {
    setCacheIdentity(ACCOUNT_ID);
    serveOwnData(() => setCacheIdentity(null));
    const queryClient = new QueryClient();

    await prefetchOwnData(queryClient);

    expect(
      queryClient.getQueryData(SHOPPING_LIST_QUERY_KEYS.byId(WEEKLY.id)),
    ).toBeUndefined();
    expect(
      queryClient.getQueryData(SHOPPING_LIST_QUERY_KEYS.byId(PARTY.id)),
    ).toBeUndefined();
  });
});
