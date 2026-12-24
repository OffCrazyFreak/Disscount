import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import WatchlistClient from "@/features/watchlist/components/watchlist-client";
import { renderWithProviders } from "@/test/render";

const data = vi.hoisted(() => ({
  canShowAccountData: true,
  isWatchlistLoaded: true,
  shoppingListItemsLoading: false,
  filteredSuggestionItems: [] as { productApiId: string }[],
}));

vi.mock("@/features/watchlist/hooks/use-watchlist-data", () => ({
  useWatchlistData: () => ({
    ...data,
    userLoading: false,
    watchlistLoading: false,
    hasWatchedProducts: true,
    pinnedStoreChainCodes: [],
    hasPinnedStores: false,
    productsLoading: false,
    pricesLoading: false,
    hasPrices: true,
    pricesUpdatedAt: 0,
    filteredItems: [],
    watchedItems: [],
  }),
}));

vi.mock("@/i18n/navigation", () => ({ usePathname: () => "/watchlist" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/features/watchlist/hooks/use-mark-price-drops-seen", () => ({
  useMarkPriceDropsSeen: () => undefined,
}));

// The rule itself is covered with the page that owns it; here only whether it applies.
vi.mock("@/hooks/runtime/use-is-not-saved-offline", () => ({
  useIsNotSavedOffline: (hasSavedData: boolean) => !hasSavedData,
}));

// The sections have their own data needs; this file covers only the section tabs.
vi.mock("@/components/custom/search/search-bar", () => ({
  default: () => null,
}));
vi.mock("@/features/watchlist/components/watchlist-header", () => ({
  default: () => null,
}));
vi.mock("@/features/watchlist/components/watchlist-list", () => ({
  default: () => null,
}));
vi.mock("@/components/custom/common/feedback/login-required", () => ({
  default: () => <p>login required</p>,
}));
vi.mock("@/features/watchlist/components/watchlist-suggestions", () => ({
  default: () => <p>suggestions</p>,
}));

const NAV = { name: "Odjeljci praćenja" };

describe("WatchlistClient section tabs", () => {
  it("does not offer a suggestions tab while suggestions load", () => {
    data.shoppingListItemsLoading = true;
    data.filteredSuggestionItems = [];
    renderWithProviders(<WatchlistClient />);

    expect(screen.queryByText("suggestions")).not.toBeInTheDocument();
    expect(screen.queryByRole("tablist", NAV)).not.toBeInTheDocument();
  });

  it("offers the suggestions with their count once they arrive", () => {
    data.shoppingListItemsLoading = false;
    data.filteredSuggestionItems = [
      { productApiId: "a" },
      { productApiId: "b" },
    ];
    renderWithProviders(<WatchlistClient />);

    const tabList = screen.getByRole("tablist", NAV);
    expect(
      within(tabList).getByRole("tab", { name: /Prijedlozi.* 2$/ }),
    ).toHaveAttribute("aria-selected", "false");
  });
});

describe("WatchlistClient offline", () => {
  it("shows the saved watchlist for an account the session check could not confirm", () => {
    data.canShowAccountData = true;
    renderWithProviders(<WatchlistClient />);

    expect(screen.queryByText("login required")).not.toBeInTheDocument();
  });

  it("asks a signed-out visitor to log in", () => {
    data.canShowAccountData = false;
    renderWithProviders(<WatchlistClient />);

    expect(screen.getByText("login required")).toBeInTheDocument();
    data.canShowAccountData = true;
  });

  it("says the watchlist is not saved offline when this device never loaded it", () => {
    data.isWatchlistLoaded = false;
    renderWithProviders(<WatchlistClient />);
    data.isWatchlistLoaded = true;

    expect(
      screen.getByText(/nije spremljena za korištenje bez interneta/),
    ).toBeInTheDocument();
  });
});
