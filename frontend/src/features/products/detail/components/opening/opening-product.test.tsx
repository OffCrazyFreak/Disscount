import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import OpeningProduct from "@/features/products/detail/components/opening/opening-product";
import { setOpeningProduct } from "@/hooks/state/use-opening-product";
import type { ProductResponse } from "@/lib/cijene-api/schemas";

vi.mock(
  "@/features/products/detail/components/opening/opening-product-view",
  () => ({
    default: ({ product }: { product: ProductResponse }) => (
      <div data-opening-product>{product.name}</div>
    ),
  }),
);

vi.mock("@/utils/browser/when-idle", () => ({
  whenIdle: (run: () => void) => {
    run();
    return () => {};
  },
}));

const milk = { ean: "385001", name: "Mlijeko 1 l" } as ProductResponse;

describe("OpeningProduct", () => {
  it("shows the tapped product until another tap replaces it", async () => {
    render(<OpeningProduct />);
    act(() => setOpeningProduct(milk));

    fireEvent.click(await screen.findByText("Mlijeko 1 l"));
    expect(screen.queryByText("Mlijeko 1 l")).not.toBeNull();

    fireEvent.click(document.body);
    expect(screen.queryByText("Mlijeko 1 l")).toBeNull();
  });

  it("goes away on the browser's Back", async () => {
    render(<OpeningProduct />);
    act(() => setOpeningProduct(milk));
    await screen.findByText("Mlijeko 1 l");

    fireEvent.popState(window);

    expect(screen.queryByText("Mlijeko 1 l")).toBeNull();
  });

  it("goes away when the keyboard moves on or searches again", async () => {
    render(
      <>
        <a href="#next">Next</a>
        <form aria-label="Search" />
        <OpeningProduct />
      </>,
    );
    act(() => setOpeningProduct(milk));
    await screen.findByText("Mlijeko 1 l");

    act(() => screen.getByRole("link", { name: "Next" }).focus());
    expect(screen.queryByText("Mlijeko 1 l")).toBeNull();

    act(() => setOpeningProduct(milk));
    fireEvent.submit(screen.getByRole("form", { name: "Search" }));
    expect(screen.queryByText("Mlijeko 1 l")).toBeNull();
  });

  it("does not cover a list opened after a tap somewhere else", async () => {
    setOpeningProduct(milk);
    render(<OpeningProduct />);
    await act(() => vi.dynamicImportSettled());
    expect(screen.queryByText("Mlijeko 1 l")).toBeNull();

    act(() => setOpeningProduct(milk));
    expect(screen.queryByText("Mlijeko 1 l")).not.toBeNull();
  });
});
