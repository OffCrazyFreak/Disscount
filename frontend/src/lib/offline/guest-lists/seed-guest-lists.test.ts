import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import type { ShoppingListDto } from "@/lib/api/types";

const saved = vi.hoisted(() => ({ lists: [] as unknown[] }));

vi.mock("@/lib/offline/guest-lists/guest-list-store", () => ({
  readGuestLists: async () => saved.lists,
}));

const { isSeededGuestCopy, seedGuestLists } =
  await import("@/lib/offline/guest-lists/seed-guest-lists");

function list(id: string, title: string) {
  return { id, title, items: [] } as unknown as ShoppingListDto;
}

describe("seedGuestLists", () => {
  it("puts saved shared lists back without replacing a fresher copy", async () => {
    saved.lists = [
      { list: list("a", "saved a"), lastOpenedAt: 1, firstSavedAt: 1 },
      { list: list("b", "saved b"), lastOpenedAt: 1, firstSavedAt: 1 },
    ];
    const queryClient = new QueryClient();
    queryClient.setQueryData(["shoppingLists", "b"], list("b", "fresh b"));

    await seedGuestLists(queryClient);

    expect(queryClient.getQueryData(["shoppingLists", "a"])).toEqual(
      list("a", "saved a"),
    );
    expect(queryClient.getQueryData(["shoppingLists", "b"])).toEqual(
      list("b", "fresh b"),
    );
  });

  it("marks a seeded copy until it is fetched again, so no account snapshot keeps it", async () => {
    saved.lists = [
      { list: list("c", "saved c"), lastOpenedAt: 5, firstSavedAt: 5 },
    ];
    const queryClient = new QueryClient();

    await seedGuestLists(queryClient);
    const query = queryClient
      .getQueryCache()
      .find({ queryKey: ["shoppingLists", "c"] })!;
    expect(isSeededGuestCopy(query)).toBe(true);

    queryClient.setQueryData(["shoppingLists", "c"], list("c", "fresh c"));
    expect(isSeededGuestCopy(query)).toBe(false);
  });
});
