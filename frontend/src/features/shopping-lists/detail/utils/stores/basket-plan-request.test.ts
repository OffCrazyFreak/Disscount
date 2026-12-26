import { describe, expect, it } from "vitest";

import type { ShoppingListItemDto } from "@/lib/api/schemas/lists/shopping-list-item";
import {
  basketPlanRequest,
  itemForKey,
} from "@/features/shopping-lists/detail/utils/stores/basket-plan-request";
import { itemsToCompare } from "@/features/shopping-lists/utils/catalog-items";

function item(fields: Partial<ShoppingListItemDto>): ShoppingListItemDto {
  return {
    id: fields.ean ?? fields.name ?? "plain",
    shoppingListId: "list",
    name: "Mlijeko",
    amount: 1,
    isChecked: false,
    ean: null,
    brand: null,
    quantity: null,
    unit: null,
    chainCode: null,
    avgPrice: null,
    storePrice: null,
    createdAt: "2026-12-19T10:00:00Z",
    updatedAt: "2026-12-19T10:00:00Z",
    updatedByUserId: null,
    ...fields,
  };
}

describe("basketPlanRequest", () => {
  it("plans only products still to buy and rounds the position to about 100 m", () => {
    const request = basketPlanRequest(
      [
        item({ ean: "3850000000001", amount: 2 }),
        item({ ean: "3850000000002", isChecked: true }),
        item({ name: "Kruh s tržnice" }),
      ],
      { lat: 45.813049, lon: 15.977512 },
      3,
    );

    expect(request).toEqual({
      items: [{ key: "3850000000001", amount: 2 }],
      chains: null,
      lat: 45.813,
      lon: 15.978,
      radiusKm: 3,
    });
  });

  it("asks for nothing when no product is left to buy", () => {
    expect(
      basketPlanRequest([item({ name: "Kruh" })], { lat: 45.8, lon: 16 }, 3),
    ).toBeNull();
  });
});

describe("itemForKey", () => {
  it("finds the item of a barcode the backend answered without its leading zero", () => {
    const items = itemsToCompare([item({ ean: "03850000000001" })]);

    expect(itemForKey(items, "3850000000001")?.ean).toBe("03850000000001");
  });
});
