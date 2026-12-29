import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import useSeedPreferredFilters from "@/features/products/hooks/filters/use-seed-preferred-filters";

const account = vi.hoisted(() => ({
  accountUser: { pinnedStores: [{ storeApiId: "konzum" }], pinnedPlaces: [] },
  hasRememberedAccount: false,
}));
const router = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock("@/context/user-context", () => ({ useUser: () => account }));
vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/products",
  useRouter: () => router,
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

describe("useSeedPreferredFilters", () => {
  beforeEach(() => vi.clearAllMocks());

  it("seeds the pinned shops only after the first check confirms the account", () => {
    account.hasRememberedAccount = true;
    const { rerender } = renderHook(() => useSeedPreferredFilters());
    expect(router.replace).not.toHaveBeenCalled();

    account.hasRememberedAccount = false;
    rerender();

    expect(router.replace).toHaveBeenCalledWith("/products?chain=konzum", {
      scroll: false,
    });
  });
});
