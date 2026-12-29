import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import SavedProductShell from "@/features/products/detail/components/saved-product-shell";
import { renderWithProviders } from "@/test/render";

vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/products/3850104051029",
}));
vi.mock("@/features/products/detail/components/product-detail-client", () => ({
  default: ({ ean }: { ean: string }) => <p>product {ean}</p>,
}));

describe("SavedProductShell", () => {
  it("shows the product named in the address it is served at", () => {
    renderWithProviders(<SavedProductShell />);

    expect(screen.getByText("product 3850104051029")).toBeInTheDocument();
  });
});
