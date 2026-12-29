import { summarizeChainPrices } from "@/features/products/utils/prices/product-list-prices";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import ProductUnitPriceDetails from "@/features/products/components/product-item/product-price";
import { toNearbyProduct } from "@/lib/cijene-api/nearby/nearby-shapes";
import { renderWithProviders } from "@/test/render";

function savedMilk(days: string[]) {
  const key = "3850000000001";
  return toNearbyProduct(
    key,
    {
      askedKey: key,
      product: {
        id: 1,
        key,
        name: "Mlijeko",
        brand: null,
        amount: "1",
        unit: "l",
      },
      prices: days.map((date, index) => ({
        productId: 1,
        chain: String(index),
        store: "1",
        date,
        priceCents: 120 + index,
        specialCents: null,
      })),
    },
    undefined,
  );
}

describe("saved product price dates", () => {
  it("shows both ends of a range without listing every chain", () => {
    const product = savedMilk(["2026-12-27", "2026-12-22", "2026-12-24"]);
    renderWithProviders(<ProductUnitPriceDetails product={product} />);
    expect(
      screen.getByText("od 22.12.2026. do 27.12.2026."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/24\.12\.2026/)).not.toBeInTheDocument();
  });

  it("only dates the selected saved chains, never a separate town quote or an unknown price", () => {
    const product = savedMilk(["2026-12-22", "2026-12-27"]);
    const price = summarizeChainPrices(product, new Set(["1"]));
    const { rerender } = renderWithProviders(
      <ProductUnitPriceDetails product={product} price={price} />,
    );
    expect(screen.getByText("27.12.2026.")).toBeInTheDocument();
    rerender(
      <ProductUnitPriceDetails
        product={product}
        price={{ minPrice: 1, maxPrice: 2, scope: "locations" }}
      />,
    );
    expect(screen.queryByText(/12\.2026/)).not.toBeInTheDocument();
    rerender(<ProductUnitPriceDetails product={product} price={null} />);
    expect(screen.queryByText(/12\.2026/)).not.toBeInTheDocument();
  });

  it("shows a single date once and leaves online cards unchanged", () => {
    const product = savedMilk(["2026-12-22", "2026-12-22"]);
    const { rerender } = renderWithProviders(
      <ProductUnitPriceDetails product={product} />,
    );
    expect(screen.getByText("22.12.2026.")).toBeInTheDocument();
    rerender(<ProductUnitPriceDetails product={{ ...product }} />);
    expect(screen.queryByText(/22\.12\.2026/)).not.toBeInTheDocument();
  });
});
