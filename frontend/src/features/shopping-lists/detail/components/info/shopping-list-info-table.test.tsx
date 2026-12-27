import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import ShoppingListInfoTable from "@/features/shopping-lists/detail/components/info/shopping-list-info-table";
import type { ShoppingListDto } from "@/lib/api/types";
import { UNSET_ITEM_FIELDS } from "@/test/backend/unset-item-fields";
import { renderWithProviders } from "@/test/render";

const LIST: ShoppingListDto = {
  id: "list-1",
  title: "Tjedna kupnja",
  ownerId: null,
  linkAccess: null,
  myAccess: "OWNER",
  aisleOrder: null,
  updatedAt: "2026-11-01T10:00:00",
  createdAt: "2026-11-01T09:00:00",
  items: [
    {
      ...UNSET_ITEM_FIELDS,
      id: "milk",
      ean: "111",
      name: "Mlijeko",
      amount: 1,
      isChecked: false,
      shoppingListId: "list-1",
      createdAt: "2026-11-01T09:30:00",
    },
  ],
};

function cellOf(label: string) {
  return screen.getByText(label).closest("td");
}

describe("ShoppingListInfoTable", () => {
  it("leaves the totals empty when no price loaded, instead of saying 0 euros", () => {
    renderWithProviders(
      <ShoppingListInfoTable
        shoppingList={LIST}
        averagePrices={{}}
        unloadedItemIds={new Set(["milk"])}
      />,
    );

    expect(cellOf("Ukupno:")).not.toHaveTextContent("0,00");
    expect(cellOf("Preostalo:")).not.toHaveTextContent("0,00");
    expect(screen.getByText(/čija se cijena nije učitala/)).toBeInTheDocument();
    expect(screen.queryByText(/bez cijene/i)).not.toBeInTheDocument();
  });

  it("does not say prices failed while the phone looks for them", () => {
    renderWithProviders(
      <ShoppingListInfoTable
        shoppingList={LIST}
        averagePrices={{}}
        unloadedItemIds={new Set(["milk"])}
        isPhoneLooking
      />,
    );

    expect(
      screen.queryByText(/čija se cijena nije učitala/),
    ).not.toBeInTheDocument();
  });

  it("still says 0 euros for a product no store has a price for", () => {
    renderWithProviders(
      <ShoppingListInfoTable
        shoppingList={LIST}
        averagePrices={{}}
        unloadedItemIds={new Set()}
      />,
    );

    expect(cellOf("Ukupno:")).toHaveTextContent("0,00");
    expect(
      screen.queryByText(/čija se cijena nije učitala/),
    ).not.toBeInTheDocument();
  });
});
