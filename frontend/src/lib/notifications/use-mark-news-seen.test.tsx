import { onlineManager, QueryClient } from "@tanstack/react-query";
import { waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NOTIFICATION_QUERY_KEYS } from "@/lib/api/notifications/keys";
import { useMarkNewsSeen } from "@/lib/notifications/use-mark-news-seen";
import type { PriceDropDto, SeenRequest, ShownNews } from "@/lib/api/types";
import { useBellQuery } from "@/lib/api/notifications/hooks";
import { priceDrop, shopPrice, shownNews } from "@/test/fixtures/bell-fixtures";
import { server } from "@/test/msw-server";
import { renderHookWithProviders } from "@/test/render";

const page = vi.hoisted(() => ({ isVisible: true }));

vi.mock("@/hooks/runtime/use-page-visible", () => ({
  default: () => page.isVisible,
}));

vi.mock("@/context/user-context", () => ({
  useUser: () => ({ isAuthenticated: true }),
}));

const KAVA = priceDrop("Kava", [shopPrice("lidl", 240)]);

function useBellOnScreen() {
  const drops = useBellQuery().data?.priceDrops ?? [];
  const wasMarked = useMarkNewsSeen(drops);

  return drops.filter(wasMarked).map((drop) => drop.name);
}

let answered: PriceDropDto;
let asked: number;
let seen: ShownNews[][];

function serve(seenStatus: number) {
  server.use(
    http.get("*/api/notifications/me", () => {
      asked += 1;
      return HttpResponse.json({
        priceDrops: [answered],
        expiringCards: [],
        watchedPrices: [],
      });
    }),
    http.put("*/api/notifications/me/seen", async ({ request }) => {
      seen.push(((await request.json()) as SeenRequest).news);
      return HttpResponse.json({}, { status: seenStatus });
    }),
  );
}

beforeEach(() => {
  answered = KAVA;
  asked = 0;
  seen = [];
  page.isVisible = true;
});

afterEach(() => onlineManager.setOnline(true));

describe("useMarkNewsSeen", () => {
  it("asks once per visit, even when the server keeps failing", async () => {
    serve(500);

    const { result } = renderHookWithProviders(useBellOnScreen);

    await waitFor(() => expect(asked).toBe(2));
    await waitFor(() => expect(result.current).toEqual(["Kava"]));
    expect(seen).toEqual([[shownNews(KAVA)]]);
  });

  it("waits in a background tab until the person looks", async () => {
    serve(200);
    page.isVisible = false;

    const queryClient = new QueryClient();
    const { rerender } = renderHookWithProviders(useBellOnScreen, {
      queryClient,
    });
    await waitFor(() =>
      expect(
        queryClient.getQueryData(NOTIFICATION_QUERY_KEYS.bell),
      ).toBeDefined(),
    );
    expect(seen).toEqual([]);

    page.isVisible = true;
    rerender();
    await waitFor(() => expect(seen).toEqual([[shownNews(KAVA)]]));
  });

  it("marks what the server answers now, not what was saved yesterday", async () => {
    const ulje = priceDrop("Ulje", [shopPrice("spar", 240)]);
    const queryClient = new QueryClient();
    queryClient.setQueryData(
      NOTIFICATION_QUERY_KEYS.bell,
      { priceDrops: [ulje], expiringCards: [], watchedPrices: [] },
      { updatedAt: 1 },
    );
    serve(200);

    renderHookWithProviders(useBellOnScreen, { queryClient });

    await waitFor(() => expect(seen).toEqual([[shownNews(KAVA)]]));
  });

  it("marks nothing offline, where a saved copy is all there is", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(
      NOTIFICATION_QUERY_KEYS.bell,
      { priceDrops: [KAVA], expiringCards: [], watchedPrices: [] },
      { updatedAt: 1 },
    );
    serve(200);
    onlineManager.setOnline(false);

    const { result } = renderHookWithProviders(useBellOnScreen, {
      queryClient,
    });
    expect(result.current).toEqual([]);

    onlineManager.setOnline(true);
    await waitFor(() => expect(seen).toEqual([[shownNews(KAVA)]]));
    expect(asked).toBeGreaterThan(0);
  });

  it("marks a further price fall of the same row on the same visit", async () => {
    const queryClient = new QueryClient();
    serve(200);
    renderHookWithProviders(useBellOnScreen, { queryClient });
    await waitFor(() => expect(seen).toEqual([[shownNews(KAVA)]]));

    answered = { ...KAVA, newsAt: "2026-12-25T08:00:00" };
    await queryClient.invalidateQueries();

    await waitFor(() =>
      expect(seen).toEqual([[shownNews(KAVA)], [shownNews(answered)]]),
    );
  });

  it("leaves offers that are not on screen new", async () => {
    serve(200);
    const { result } = renderHookWithProviders(() => {
      useMarkNewsSeen([]);
      return useBellQuery();
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(seen).toEqual([]);
  });
});
