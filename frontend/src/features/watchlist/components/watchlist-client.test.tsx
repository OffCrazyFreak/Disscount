import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import WatchlistClient from "@/features/watchlist/components/watchlist-client";
import { renderWithProviders } from "@/test/render";

const data = vi.hoisted(() => ({
  watchlistQuery: {
    data: [] as unknown[] | undefined,
    isLoading: false,
    isFetching: false,
    isSuccess: true,
    isError: false,
    isPaused: false,
    refetch: vi.fn(),
  },
  shoppingListItemsLoading: false,
  filteredSuggestionItems: [] as { productApiId: string }[],
}));

vi.mock("@/features/watchlist/hooks/use-watchlist-data", () => ({
  useWatchlistData: () => ({
    ...data,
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

const account = vi.hoisted(() => ({ isSignedOut: false }));
vi.mock("@/context/user-context", () => ({
  useUser: () => ({ ...account, isInitializing: false }),
}));

vi.mock("@/i18n/navigation", () => ({ usePathname: () => "/watchlist" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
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

describe("WatchlistClient after a failed load", () => {
  it("says so and tries again, instead of calling the watchlist empty", async () => {
    Object.assign(data.watchlistQuery, { data: undefined, isError: true });
    renderWithProviders(<WatchlistClient />);
    Object.assign(data.watchlistQuery, { data: [], isError: false });

    await userEvent.click(
      screen.getByRole("button", { name: "Pokušaj ponovno" }),
    );

    expect(data.watchlistQuery.refetch).toHaveBeenCalledOnce();
  });
});

describe("WatchlistClient offline", () => {
  it("shows the saved watchlist for an account the session check could not confirm", () => {
    account.isSignedOut = false;
    renderWithProviders(<WatchlistClient />);

    expect(screen.queryByText("login required")).not.toBeInTheDocument();
  });

  it("asks a signed-out visitor to log in", () => {
    account.isSignedOut = true;
    renderWithProviders(<WatchlistClient />);

    expect(screen.getByText("login required")).toBeInTheDocument();
    account.isSignedOut = false;
  });

  it("says the watchlist is not saved offline when this device never loaded it", () => {
    data.watchlistQuery.isSuccess = false;
    renderWithProviders(<WatchlistClient />);
    data.watchlistQuery.isSuccess = true;

    expect(
      screen.getByText(/nije spremljena za korištenje bez interneta/),
    ).toBeInTheDocument();
  });
});
