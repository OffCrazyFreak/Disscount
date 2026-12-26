import { describe, expect, it } from "vitest";

import { formatShoppingListForSharing } from "@/features/shopping-lists/utils/shopping-list-share-utils";
import type { ShoppingListDto, ShoppingListItemDto } from "@/lib/api/types";

type Translator = Parameters<typeof formatShoppingListForSharing>[1];

const t = ((key: string) => key) as unknown as Translator;

function item(overrides: Partial<ShoppingListItemDto>): ShoppingListItemDto {
  return {
    id: "item",
    shoppingListId: "list",
    ean: null,
    brand: null,
    name: "Kruh",
    quantity: null,
    unit: null,
    amount: 1,
    isChecked: false,
    chainCode: null,
    avgPrice: null,
    storePrice: null,
    createdAt: "2026-11-03T09:15:00",
    updatedAt: "2026-11-03T09:15:00",
    updatedByUserId: null,
    ...overrides,
  };
}

function share(items: ShoppingListItemDto[], title = "Tjedna kupnja") {
  const list: ShoppingListDto = {
    id: "list",
    title,
    ownerId: "user-1",
    linkAccess: "VIEW",
    myAccess: "OWNER",
    aisleOrder: null,
    createdAt: "2026-11-03T09:00:00",
    updatedAt: "2026-11-03T09:15:00",
    items,
  };

  return formatShoppingListForSharing(list, t, "hr", {});
}

describe("formatShoppingListForSharing", () => {
  it("keeps a user's asterisks and tildes from opening bold or strikethrough", () => {
    const text = share([item({ name: "Sok ~jabuka~" })], "*Party*");

    expect(text).toContain("📋 *∗Party∗*");
    expect(text).toContain("1. ⬜ Sok ⁓jabuka⁓");
  });

  it("strikes a bought item through and lists it after the open ones", () => {
    const text = share([
      item({ id: "a", name: "Mlijeko", isChecked: true }),
      item({ id: "b", name: "Kruh", amount: 2 }),
    ]);

    expect(text).toContain("1. ⬜ Kruh x2\n2. ✅ ~Mlijeko~");
  });
});
