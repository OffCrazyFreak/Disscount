import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { chain, product } from "@/test/fixtures/price-fixtures";
import { renderWithProviders } from "@/test/render";
import ProductInfoTable from "./product-info-table";
import ProductOverview from "./product-overview";

describe.each([ProductInfoTable, ProductOverview])("%s", (View) => {
  it("keeps the shelf price range when offers have no common size", () => {
    const item = product([chain("bakmaz", 0.89), chain("djelo", 24.95)]);
    renderWithProviders(<View product={item} photo={() => null} />);
    expect(screen.getByText("Cijene:")).toBeInTheDocument();
    expect(screen.getByText(/0,89/)).toBeInTheDocument();
    expect(screen.getByText(/24,95/)).toBeInTheDocument();
    expect(screen.queryByText("Jedinične cijene:")).not.toBeInTheDocument();
    expect(screen.queryByText("Količina:")).not.toBeInTheDocument();
  });
  it("shows a known size without inventing a shelf price", () => {
    renderWithProviders(
      <View
        product={product([], { quantity: "1", unit: "kg" })}
        photo={() => null}
      />,
    );
    expect(screen.getByText("Količina:")).toBeInTheDocument();
    expect(screen.queryByText("Cijene:")).not.toBeInTheDocument();
  });
});
