import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import ShoppingListStoresBody from "@/features/shopping-lists/detail/components/stores/shopping-list-stores-body";
import { renderWithProviders } from "@/test/render";

function renderBody(hasError: boolean, hasChains: boolean) {
  renderWithProviders(
    <ShoppingListStoresBody
      isLoading={false}
      hasItems
      hasActiveItems
      hasError={hasError}
      hasChains={hasChains}
    >
      <p>chains</p>
    </ShoppingListStoresBody>,
  );
}

describe("ShoppingListStoresBody", () => {
  it("keeps the chains it has when only some prices did not load", () => {
    renderBody(true, true);

    expect(screen.getByText("chains")).toBeInTheDocument();
  });

  it("offers another try when no price loaded", () => {
    renderBody(true, false);

    expect(screen.getByText("Cijene se nisu učitale.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Pokušaj ponovno" }),
    ).toBeInTheDocument();
  });

  it("says there are no prices when every lookup answered", () => {
    renderBody(false, false);

    expect(
      screen.queryByRole("button", { name: "Pokušaj ponovno" }),
    ).not.toBeInTheDocument();
  });
});
