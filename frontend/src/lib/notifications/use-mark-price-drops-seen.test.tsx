import { onlineManager, QueryClient } from "@tanstack/react-query";
import { waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NOTIFICATION_QUERY_KEYS } from "@/lib/api/notifications/keys";
import { useMarkPriceDropsSeen } from "@/lib/notifications/use-mark-price-drops-seen";
import { priceDrop, shopPrice } from "@/test/fixtures/bell-fixtures";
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

let asked: number;
let seen: string[][];

function serve(seenStatus: number) {
  server.use(
    http.get("*/api/notifications/me", () => {
      asked += 1;
      return HttpResponse.json({ priceDrops: [KAVA], watchedPrices: [] });
    }),
    http.put("*/api/notifications/me/seen", async ({ request }) => {
      seen.push(((await request.json()) as { ids: string[] }).ids);
      return HttpResponse.json({}, { status: seenStatus });
    }),
  );
}

beforeEach(() => {
  asked = 0;
  seen = [];
  page.isVisible = true;
});

afterEach(() => onlineManager.setOnline(true));

describe("useMarkPriceDropsSeen", () => {
  it("asks once per visit, even when the server keeps failing", async () => {
    serve(500);

    const { result } = renderHookWithProviders(useMarkPriceDropsSeen);

    await waitFor(() => expect(asked).toBe(2));
    await waitFor(() => expect(result.current).toEqual([KAVA.id]));
    expect(seen).toEqual([[KAVA.id]]);
  });

  it("waits in a background tab until the person looks", async () => {
    serve(200);
    page.isVisible = false;

    const queryClient = new QueryClient();
    const { rerender } = renderHookWithProviders(useMarkPriceDropsSeen, {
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
    await waitFor(() => expect(seen).toEqual([[KAVA.id]]));
  });

  it("marks what the server answers now, not what was saved yesterday", async () => {
    const ulje = priceDrop("Ulje", [shopPrice("spar", 240)]);
    const queryClient = new QueryClient();
    queryClient.setQueryData(
      NOTIFICATION_QUERY_KEYS.bell,
      { priceDrops: [ulje], watchedPrices: [] },
      { updatedAt: 1 },
    );
    serve(200);

    renderHookWithProviders(useMarkPriceDropsSeen, { queryClient });

    await waitFor(() => expect(seen).toEqual([[KAVA.id]]));
  });

  it("marks nothing offline, where a saved copy is all there is", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(
      NOTIFICATION_QUERY_KEYS.bell,
      { priceDrops: [KAVA], watchedPrices: [] },
      { updatedAt: 1 },
    );
    serve(200);
    onlineManager.setOnline(false);

    const { result } = renderHookWithProviders(useMarkPriceDropsSeen, {
      queryClient,
    });
    expect(result.current).toEqual([]);

    onlineManager.setOnline(true);
    await waitFor(() => expect(seen).toEqual([[KAVA.id]]));
    expect(asked).toBeGreaterThan(0);
  });
});
