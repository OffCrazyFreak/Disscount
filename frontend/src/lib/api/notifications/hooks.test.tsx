import { act, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { describe, expect, it } from "vitest";

import { useBellQuery, useMarkSeen } from "@/lib/api/notifications/hooks";
import type { BellDto } from "@/lib/api/types";
import { priceDrop, shopPrice } from "@/test/fixtures/bell-fixtures";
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

const newNames = (bell?: BellDto) =>
  bell?.priceDrops.filter((drop) => drop.isNew).map((drop) => drop.name);

describe("useMarkSeen", () => {
  it("clears the given rows before the server answers and leaves the others new", async () => {
    let seen: unknown;
    let answer = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));

    serveBell(() => ({ priceDrops: [KAVA, ULJE], watchedPrices: [] }));
    server.use(
      http.put("*/api/notifications/me/seen", async ({ request }) => {
        seen = await request.json();
        await answered;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { result } = renderHookWithProviders(useBellAndSeen);
    await waitFor(() => expect(result.current.bell.data).toBeDefined());
    act(() => result.current.seen.mutate([KAVA.id]));

    await waitFor(() =>
      expect(newNames(result.current.bell.data)).toEqual(["Ulje"]),
    );
    await waitFor(() => expect(seen).toEqual({ ids: [KAVA.id] }));
    answer();
  });

  it("brings the number back when the server never heard of it", async () => {
    serveBell(() => ({ priceDrops: [KAVA], watchedPrices: [] }));
    server.use(
      http.put("*/api/notifications/me/seen", () =>
        HttpResponse.json({}, { status: 500 }),
      ),
    );

    const { result } = renderHookWithProviders(useBellAndSeen);
    await waitFor(() => expect(result.current.bell.data).toBeDefined());
    act(() => result.current.seen.mutate([KAVA.id]));

    await waitFor(() => expect(result.current.seen.isError).toBe(true));
    await waitFor(() =>
      expect(newNames(result.current.bell.data)).toEqual(["Kava"]),
    );
  });
});
