import { onlineManager, QueryClient } from "@tanstack/react-query";
import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import ShoppingListStoreSummary from "@/features/shopping-lists/detail/components/stores/shopping-list-stores-list";
import type { ShoppingListDto, ShoppingListItemDto } from "@/lib/api/types";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { UNSET_ITEM_FIELDS } from "@/test/backend/unset-item-fields";
import { chain, product } from "@/test/fixtures/price-fixtures";
import { renderWithProviders } from "@/test/render";

vi.mock("@/context/user-context", () => ({
  useUser: () => ({ accountUser: null, isAuthenticated: false }),
}));
vi.mock(
  "@/features/shopping-lists/detail/components/stores/shopping-list-store-card",
  () => ({
    default: ({ shoppingList }: { shoppingList: ShoppingListDto }) => (
      <p>compares {shoppingList.items.map((item) => item.id).join(", ")}</p>
    ),
  }),
);

function item(id: string, ean: string): ShoppingListItemDto {
  return {
    ...UNSET_ITEM_FIELDS,
    id,
    ean,
    name: id,
    amount: 1,
    isChecked: false,
    shoppingListId: "list-1",
    createdAt: "2026-11-01T09:30:00",
  };
}

function listOf(items: ShoppingListItemDto[]): ShoppingListDto {
  return {
    id: "list-1",
    title: "Tjedna kupnja",
    ownerId: null,
    linkAccess: null,
    myAccess: "OWNER",
    aisleOrder: null,
    updatedAt: "2026-11-01T10:00:00",
    createdAt: "2026-11-01T09:00:00",
    items,
  };
}

function renderSummary(items: ShoppingListItemDto[], isPhoneLooking = false) {
  // Nothing may be fetched, so only the seeded product has prices.
  onlineManager.setOnline(false);
  const queryClient = new QueryClient();
  queryClient.setQueryData(
    CIJENE_QUERY_KEYS.productByEan("111"),
    product([chain("konzum", 1, 1.2, 1.1)], { ean: "111", name: "Mlijeko" }),
  );

  renderWithProviders(
    <ShoppingListStoreSummary
      shoppingList={listOf(items)}
      unloadedItemIds={new Set(["butter"])}
      isPhoneLooking={isPhoneLooking}
    />,
    { queryClient },
  );
}

afterEach(() => onlineManager.setOnline(true));

describe("ShoppingListStoreSummary", () => {
  it("compares only what loaded and says how much did not", () => {
    renderSummary([item("milk", "111"), item("butter", "222")]);

    expect(screen.getByText("compares milk")).toBeInTheDocument();
    expect(
      screen.getByText("Cijene za 1 stavku nisu se učitale."),
    ).toBeInTheDocument();
  });

  it("waits while the phone looks through its saved prices", () => {
    renderSummary([item("butter", "222")], true);

    expect(
      screen.queryByText("Cijene se nisu učitale."),
    ).not.toBeInTheDocument();
  });
});
