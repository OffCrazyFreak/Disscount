import { act, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useBellQuery, useMarkSeen } from "@/lib/api/notifications/hooks";
import type { BellDto } from "@/lib/api/types";
import { priceDrop, shopPrice, shownNews } from "@/test/fixtures/bell-fixtures";
import { server } from "@/test/msw-server";
import { renderHookWithProviders } from "@/test/render";

const KAVA = priceDrop("Kava", [shopPrice("lidl", 240)]);
const ULJE = priceDrop("Ulje", [shopPrice("spar", 240)]);

function serveBell(bell: () => BellDto) {
  server.use(
    http.get("*/api/notifications/me", () => HttpResponse.json(bell())),
  );
}

function useBellAndSeen() {
  return { bell: useBellQuery(), seen: useMarkSeen() };
}

function newNames(bell?: BellDto) {
  return bell?.priceDrops.filter((drop) => drop.isNew).map((drop) => drop.name);
}

afterEach(() => vi.useRealTimers());

describe("useMarkSeen", () => {
  it("clears the given rows before the server answers and leaves the others new", async () => {
    let seen: unknown;
    let answer = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));

    serveBell(() => ({
      priceDrops: [KAVA, ULJE],
      expiringCards: [],
      watchedPrices: [],
    }));
    server.use(
      http.put("*/api/notifications/me/seen", async ({ request }) => {
        seen = await request.json();
        await answered;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { result } = renderHookWithProviders(useBellAndSeen);
    await waitFor(() => expect(result.current.bell.data).toBeDefined());
    const loadedAt = result.current.bell.dataUpdatedAt;
    vi.setSystemTime(loadedAt + 60_000);
    act(() => result.current.seen.mutate([shownNews(KAVA)]));

    await waitFor(() =>
      expect(newNames(result.current.bell.data)).toEqual(["Ulje"]),
    );
    await waitFor(() => expect(seen).toEqual({ news: [shownNews(KAVA)] }));
    expect(result.current.bell.dataUpdatedAt).toBe(loadedAt);
    answer();
  });

  it("brings the number back when the server never heard of it", async () => {
    serveBell(() => ({
      priceDrops: [KAVA],
      expiringCards: [],
      watchedPrices: [],
    }));
    server.use(
      http.put("*/api/notifications/me/seen", () =>
        HttpResponse.json({}, { status: 500 }),
      ),
    );

    const { result } = renderHookWithProviders(useBellAndSeen);
    await waitFor(() => expect(result.current.bell.data).toBeDefined());
    act(() => result.current.seen.mutate([shownNews(KAVA)]));

    await waitFor(() => expect(result.current.seen.isError).toBe(true));
    await waitFor(() =>
      expect(newNames(result.current.bell.data)).toEqual(["Kava"]),
    );
  });
});
