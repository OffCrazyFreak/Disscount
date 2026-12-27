import { onlineManager } from "@tanstack/react-query";
import { waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { afterEach, describe, expect, it } from "vitest";

import { useEditCard } from "@/features/digital-cards/hooks/use-edit-card";
import { server } from "@/test/msw-server";
import { renderHookWithProviders } from "@/test/render";

function editMissingCard() {
  return renderHookWithProviders(() => useEditCard(true, "card-1")).result;
}

afterEach(() => onlineManager.setOnline(true));

describe("useEditCard", () => {
  it("tells cards that did not load from a card that is gone", async () => {
    server.use(
      http.get("*/api/digital-cards/me", () =>
        HttpResponse.json({ status: 503 }, { status: 503 }),
      ),
    );
    const result = editMissingCard();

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
    const result = editMissingCard();

    await waitFor(() => expect(result.current.loadState.notFound).toBe(true));
    expect(result.current.loadState.hasFailed).toBe(false);
  });

  it("does not wait forever offline with no saved cards", () => {
    onlineManager.setOnline(false);
    const result = editMissingCard();

    expect(result.current.loadState).toMatchObject({
      loading: false,
      hasFailed: true,
    });
  });
});
