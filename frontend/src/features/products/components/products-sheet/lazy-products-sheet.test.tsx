import {
  moveUrlToPage,
  router,
  searchBarShell,
} from "@/test/harness/search-bar-harness";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import LazyProductsSheet from "@/features/products/components/products-sheet/lazy-products-sheet";
import {
  ProductsSheetProvider,
  useProductsSheet,
} from "@/context/products-sheet-context";
import { renderWithProviders } from "@/test/render";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => true }));
// The first tap comes before the browser has been idle.
vi.mock("@/utils/browser/when-idle", () => ({ whenIdle: () => () => {} }));
vi.mock("@/context/user-context", () => ({ useUser: () => ({ user: null }) }));
vi.mock(
  "@/features/products/components/filters/product-search-filters",
  () => ({ default: () => null }),
);
vi.mock("@/components/custom/search/search-nav-button", () => ({
  default: () => null,
}));

function OpenButton() {
  const { open, isOpen } = useProductsSheet();

  return (
    <button onClick={open} data-open={isOpen}>
      Open
    </button>
  );
}

describe("LazyProductsSheet", () => {
  it("opens on a first tap that comes before its code", async () => {
    router.pathname = "/";
    const user = userEvent.setup();
    renderWithProviders(
      searchBarShell(
        <ProductsSheetProvider>
          <OpenButton />
          <LazyProductsSheet />
        </ProductsSheetProvider>,
      ),
    );
    const button = screen.getByText("Open");

    await user.click(button);

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(button).toHaveAttribute("data-open", "true");
  });

  it("stays closed when the person moves on before its code arrives", async () => {
    router.pathname = "/";
    const user = userEvent.setup();
    renderWithProviders(
      searchBarShell(
        <ProductsSheetProvider>
          <OpenButton />
          <LazyProductsSheet />
        </ProductsSheetProvider>,
      ),
    );
    const button = screen.getByText("Open");

    await user.click(button);
    moveUrlToPage("/products");

    expect(button).toHaveAttribute("data-open", "false");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
