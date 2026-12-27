import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useWalletCards } from "@/features/digital-cards/hooks/use-wallet-cards";

const { restoring, account } = vi.hoisted(() => ({
  restoring: { value: true },
  account: { isInitializing: false, hasRememberedAccount: false },
}));

vi.mock("@tanstack/react-query", () => ({
  useIsRestoring: () => restoring.value,
}));
vi.mock("@/context/user-context", () => ({
  useUser: () => ({
    isAuthenticated: false,
    canShowAccountData: true,
    ...account,
  }),
}));
vi.mock("@/lib/api", () => ({
  digitalCardService: {
    useGetMyDigitalCards: () => ({
      data: [{ id: "card" }],
      isLoading: false,
      isFetching: false,
      isSuccess: true,
      isError: false,
      isPaused: false,
    }),
  },
}));

describe("useWalletCards offline", () => {
  it("shows the saved cards for an account the session check could not confirm", () => {
    restoring.value = false;
    const { result } = renderHook(() => useWalletCards());

    expect(result.current.canAutoOpen).toBe(true);
    expect(result.current.isLoading).toBe(false);
  });

  it("stays loading until the cards are read back from disk", () => {
    restoring.value = true;
    const { result } = renderHook(() => useWalletCards());

    expect(result.current.isLoading).toBe(true);
  });
});

describe("useWalletCards while the session is checked", () => {
  it("shows a remembered account's saved cards, and opens none by itself yet", () => {
    restoring.value = false;
    Object.assign(account, {
      isInitializing: true,
      hasRememberedAccount: true,
    });
    const { result } = renderHook(() => useWalletCards());

    expect(result.current.isLoading).toBe(false);
    expect(result.current.cards).toHaveLength(1);
    expect(result.current.canAutoOpen).toBe(false);
  });

  it("keeps loading when the device remembers nobody", () => {
    Object.assign(account, {
      isInitializing: true,
      hasRememberedAccount: false,
    });
    const { result } = renderHook(() => useWalletCards());

    expect(result.current.isLoading).toBe(true);
  });
});
