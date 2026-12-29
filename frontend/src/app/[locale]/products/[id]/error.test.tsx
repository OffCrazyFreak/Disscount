import { IsRestoringProvider, QueryClient } from "@tanstack/react-query";
import { act, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import ProductRouteError from "@/app/[locale]/products/[id]/error";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { rememberLoadedAhead } from "@/lib/pages-loaded-ahead";
import { renderWithProviders } from "@/test/render";

const EAN = "3850104051029";

const { reported } = vi.hoisted(() => ({ reported: vi.fn() }));

vi.mock("next/navigation", () => ({ useParams: () => ({ id: EAN }) }));
vi.mock("@/lib/handle-boundary-error", () => ({
  handleBoundaryError: reported,
}));
vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/products/1",
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
// The product view has its own tests; this file covers which screen the error shows.
vi.mock("@/features/products/detail/components/product-detail-client", () => ({
  default: ({ ean }: { ean: string }) => <p>saved product {ean}</p>,
}));

function clientWithSavedProduct() {
  const queryClient = new QueryClient();
  queryClient.setQueryData(CIJENE_QUERY_KEYS.productByEan(EAN), {
    ean: EAN,
  });
  return queryClient;
}

describe("ProductRouteError", () => {
  it("shows the product this device saved and still reports the outage", () => {
    const error = new Error("Price API unavailable");

    renderWithProviders(<ProductRouteError error={error} retry={vi.fn()} />, {
      queryClient: clientWithSavedProduct(),
    });

    expect(screen.getByText(`saved product ${EAN}`)).toBeInTheDocument();
    expect(reported).toHaveBeenCalledWith(error);
  });

  it("shows the saved product while it asks again for a page that failed before the tap", () => {
    const retry = vi.fn();
    rememberLoadedAhead("/products/1");
    const error = Object.assign(new Error("down"), { digest: "4242" });

    renderWithProviders(<ProductRouteError error={error} retry={retry} />, {
      queryClient: clientWithSavedProduct(),
    });

    expect(screen.getByText(`saved product ${EAN}`)).toBeInTheDocument();
    expect(retry).toHaveBeenCalledOnce();
  });

  it("keeps the error page for a product this device never saved", () => {
    renderWithProviders(
      <ProductRouteError error={new Error("down")} retry={vi.fn()} />,
    );

    expect(screen.getByRole("heading")).toBeInTheDocument();
    expect(screen.queryByText(/saved product/)).not.toBeInTheDocument();
  });

  it("shows the saved product once the restore finishes after the error", () => {
    const queryClient = new QueryClient();
    const view = (isRestoring: boolean) => (
      <IsRestoringProvider value={isRestoring}>
        <ProductRouteError error={new Error("down")} retry={vi.fn()} />
      </IsRestoringProvider>
    );
    const { rerender } = renderWithProviders(view(true), { queryClient });

    act(() => {
      queryClient.setQueryData(CIJENE_QUERY_KEYS.productByEan(EAN), {
        ean: EAN,
      });
    });
    rerender(view(false));

    expect(screen.getByText(`saved product ${EAN}`)).toBeInTheDocument();
  });

  it("waits for the saved data before choosing", () => {
    renderWithProviders(
      <IsRestoringProvider value>
        <ProductRouteError error={new Error("down")} retry={vi.fn()} />
      </IsRestoringProvider>,
      { queryClient: clientWithSavedProduct() },
    );

    expect(screen.queryByText(/saved product/)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });
});
