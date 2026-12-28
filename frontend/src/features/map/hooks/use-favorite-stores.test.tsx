import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useFavoriteStores } from "@/features/map/hooks/use-favorite-stores";
import { renderHookWithProviders } from "@/test/render";

const { account, save, query } = vi.hoisted(() => ({
  account: {
    isAuthenticated: false,
    canShowAccountData: true,
    hasRememberedAccount: true,
  },
  save: vi.fn(async () => {}),
  query: {
    data: [{ storeKey: "konzum:1" }] as { storeKey: string }[] | undefined,
    isError: false,
    isFetching: false,
    isPaused: false,
    refetch: vi.fn(),
  },
}));

vi.mock("@/context/user-context", () => ({ useUser: () => account }));
vi.mock("@/lib/api/favorite-stores/hooks", () => ({
  MAX_FAVORITE_STORES: 50,
  useFavoriteStoresQuery: () => query,
  useFavoriteStoreChanges: () => ({ save }),
}));

describe("useFavoriteStores", () => {
  beforeEach(() => save.mockClear());

  it("saves nothing from a saved list the first session check has not refreshed", () => {
    const { result } = renderHookWithProviders(() => useFavoriteStores());
    act(() => result.current.toggle("lidl:2"));

    expect(result.current.keys).toEqual(["konzum:1"]);
    expect(save).not.toHaveBeenCalled();
  });

  it("saves the whole list once the account is checked", () => {
    Object.assign(account, {
      isAuthenticated: true,
      hasRememberedAccount: false,
    });
    const { result } = renderHookWithProviders(() => useFavoriteStores());
    act(() => result.current.toggle("lidl:2"));

    expect(save).toHaveBeenCalledWith(["konzum:1", "lidl:2"]);
  });

  it("asks again instead of saving over a list that did not load", () => {
    Object.assign(query, { data: undefined, isError: true });
    const { result } = renderHookWithProviders(() => useFavoriteStores());
    act(() => result.current.toggle("lidl:2"));

    expect(result.current.hasFailed).toBe(true);
    expect(save).not.toHaveBeenCalled();
    expect(query.refetch).toHaveBeenCalledOnce();
  });
});
