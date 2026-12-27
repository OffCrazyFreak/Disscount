import { onlineManager, QueryClient } from "@tanstack/react-query";
import { waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { afterEach, describe, expect, it } from "vitest";

import { useCardById } from "@/features/digital-cards/hooks/use-card-by-id";
import { DIGITAL_CARD_QUERY_KEYS } from "@/lib/api/digital-cards/keys";
import { server } from "@/test/msw-server";
import { renderHookWithProviders } from "@/test/render";

function lookUpMissingCard() {
  return renderHookWithProviders(() => useCardById("card-1")).result;
}

afterEach(() => onlineManager.setOnline(true));

describe("useCardById", () => {
  it("tells cards that did not load from a card that is gone", async () => {
    server.use(
      http.get("*/api/digital-cards/me", () =>
        HttpResponse.json({ status: 503 }, { status: 503 }),
      ),
    );
    const result = lookUpMissingCard();

    await waitFor(() =>
      expect(result.current.loadState).toEqual({
        loading: false,
        hasFailed: true,
        notFound: false,
      }),
    );
  });

  it("says a card is gone once the cards answered without it", async () => {
    server.use(http.get("*/api/digital-cards/me", () => HttpResponse.json([])));
    const result = lookUpMissingCard();

    await waitFor(() => expect(result.current.loadState.notFound).toBe(true));
    expect(result.current.loadState.hasFailed).toBe(false);
  });

  it("does not rule a card out from an older wallet when the refresh fails", async () => {
    server.use(
      http.get("*/api/digital-cards/me", () =>
        HttpResponse.json({ status: 503 }, { status: 503 }),
      ),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(DIGITAL_CARD_QUERY_KEYS.me, [], { updatedAt: 0 });
    const { result } = renderHookWithProviders(() => useCardById("card-1"), {
      queryClient,
    });

    await waitFor(() => expect(result.current.loadState.hasFailed).toBe(true));
    expect(result.current.loadState.notFound).toBe(false);
  });

  it("does not wait forever offline with no saved cards", () => {
    onlineManager.setOnline(false);
    const result = lookUpMissingCard();

    expect(result.current.loadState).toMatchObject({
      loading: false,
      hasFailed: true,
    });
  });
});
