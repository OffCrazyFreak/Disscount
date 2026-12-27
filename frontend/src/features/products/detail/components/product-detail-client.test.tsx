import { IsRestoringProvider } from "@tanstack/react-query";
import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ProductDetailClient from "@/features/products/detail/components/product-detail-client";
import type { ProductResponse } from "@/lib/cijene-api/schemas";
import { renderWithProviders } from "@/test/render";

const detail = vi.hoisted(() => ({
  product: undefined as ProductResponse | undefined,
  productLoading: false,
  hasProductFailed: false,
  productOffline: false,
  sortedChains: [],
}));

vi.mock("@/features/products/detail/hooks/use-product-detail", () => ({
  useProductDetail: () => detail,
}));

vi.mock("@/features/products/components/info/product-info-display", () => ({
  default: ({ product }: { product: ProductResponse }) => <p>{product.name}</p>,
}));

vi.mock("@/features/products/detail/components/product-chains-section", () => ({
  default: () => null,
}));

vi.mock(
  "@/features/products/detail/components/price-history/price-history-base",
  () => ({ default: () => <p>price history chart</p> }),
);

const NOT_FOUND = "Proizvod nije pronađen";
const TODAY = "2026-11-04";

describe("ProductDetailClient", () => {
  beforeEach(() => {
    // What useQuery reports while PersistQueryClientProvider restores: no data, idle, no error.
    detail.product = undefined;
    detail.productLoading = false;
    detail.hasProductFailed = false;
    detail.productOffline = false;
  });

  it("does not claim the product is missing while the cache restores", () => {
    renderWithProviders(
      <IsRestoringProvider value>
        <ProductDetailClient ean="5449000000996" today={TODAY} />
      </IsRestoringProvider>,
    );

    expect(screen.queryByText(NOT_FOUND)).not.toBeInTheDocument();
  });

  it("says the product is missing once restoring is done", () => {
    renderWithProviders(
      <ProductDetailClient ean="5449000000996" today={TODAY} />,
    );

    expect(screen.getByText(NOT_FOUND)).toBeInTheDocument();
  });

  it("offers another try when the product did not load", () => {
    detail.hasProductFailed = true;

    renderWithProviders(
      <ProductDetailClient ean="5449000000996" today={TODAY} />,
    );

    expect(
      screen.getByRole("button", { name: "Pokušaj ponovno" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(NOT_FOUND)).not.toBeInTheDocument();
  });

  it("keeps the cached product when a background refetch fails", () => {
    detail.product = {
      ean: "5449000000996",
      name: "Coca-Cola",
      chains: [],
    } as unknown as ProductResponse;
    detail.hasProductFailed = true;

    renderWithProviders(
      <ProductDetailClient ean="5449000000996" today={TODAY} />,
    );

    expect(screen.getByText("Coca-Cola")).toBeInTheDocument();
    expect(screen.queryByText(NOT_FOUND)).not.toBeInTheDocument();
  });

  it("shows the price history under a notice when no store offers the product", () => {
    detail.product = {
      ean: "5449000000996",
      name: "Coca-Cola",
      chains: [],
    } as unknown as ProductResponse;

    renderWithProviders(
      <ProductDetailClient ean="5449000000996" today={TODAY} />,
    );

    expect(screen.getByText("Trenutno nije u ponudi")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Povijest cijena" }),
    ).toBeInTheDocument();
    expect(screen.getByText("price history chart")).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
  });

  it("says the product is not saved when offline on a first visit", () => {
    detail.productOffline = true;

    renderWithProviders(
      <ProductDetailClient ean="5449000000996" today={TODAY} />,
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "Ova stranica još nije spremljena za korištenje bez interneta.",
    );
    expect(screen.queryByText(NOT_FOUND)).not.toBeInTheDocument();
  });
});
