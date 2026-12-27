import { QueryClient } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import WatchlistItemModal from "@/features/products/components/forms/watchlist/watchlist-item-modal";
import { WATCHLIST_QUERY_KEYS } from "@/lib/api/watchlist/keys";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";

const product = vi.hoisted(() => ({ read: vi.fn() }));

vi.mock("@/lib/cijene-api/nearby/use-product-or-nearby", () => ({
  useProductOrNearby: product.read,
}));
vi.mock("@/context/user-context", () => ({
  useUser: () => ({ user: null, accountUser: null, isLoading: false }),
}));

describe("WatchlistItemModal", () => {
  // Offline both reads fail the same way.
  beforeEach(() => {
    server.use(
      http.get("*/api/push/me", () => HttpResponse.error()),
      http.get("*/api/watchlist/product/:ean", () => HttpResponse.error()),
    );
  });

  it("still offers the watch when the product cannot be fetched", async () => {
    product.read.mockReturnValue({
      data: undefined,
      isLoading: false,
      hasFailed: true,
    });

    renderWithProviders(<WatchlistItemModal open ean="3850104051029" />);

    expect(screen.queryByText("Proizvod nije pronađen.")).toBeNull();
    await waitFor(
      () => expect(screen.getByRole("button", { name: "Prati" })).toBeEnabled(),
      { timeout: 4000 },
    );
  });

  it("says when the watch someone may already have did not load", async () => {
    product.read.mockReturnValue({
      data: undefined,
      isLoading: false,
      hasFailed: true,
    });

    renderWithProviders(<WatchlistItemModal open ean="3850104051029" />);

    expect(
      await screen.findByText(
        "Tvoje praćenje ovog proizvoda nije se učitalo.",
        undefined,
        { timeout: 4000 },
      ),
    ).toBeInTheDocument();
  });

  it("finds the saved watch under a padded barcode when its own check fails", async () => {
    product.read.mockReturnValue({
      data: undefined,
      isLoading: false,
      hasFailed: true,
    });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(WATCHLIST_QUERY_KEYS.me, [
      {
        id: "watch-1",
        userId: "user-1",
        productApiId: "3850104051029",
        watchType: "PERCENTAGE",
        thresholdValue: 15,
        createdAt: "2026-12-01T09:00:00",
        updatedAt: null,
      },
    ]);

    renderWithProviders(<WatchlistItemModal open ean="03850104051029" />, {
      queryClient,
    });

    expect(await screen.findByDisplayValue("15")).toBeInTheDocument();
  });

  it("says a product the server does not know was not found", () => {
    product.read.mockReturnValue({
      data: undefined,
      isLoading: false,
      hasFailed: false,
    });

    renderWithProviders(<WatchlistItemModal open ean="3850104051029" />);

    expect(screen.getByText("Proizvod nije pronađen.")).toBeInTheDocument();
  });
});
