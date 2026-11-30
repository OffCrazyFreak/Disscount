import { describe, expect, it } from "vitest";

import { MAX_SHOPPING_LIST_ITEM_AMOUNT } from "@/constants/shopping-list";
import { shoppingListDtoSchema } from "@/lib/api/schemas/lists/shopping-list";
import {
  shoppingListItemDtoSchema,
  shoppingListItemRequestSchema,
} from "@/lib/api/schemas/lists/shopping-list-item";
import {
  WatchType,
  watchlistItemDtoSchema,
} from "@/lib/api/schemas/lists/watchlist";
import {
  userDtoSchema,
  userRequestSchema,
} from "@/lib/api/schemas/user/auth-user";
import { storedUser } from "@/test/fixtures/stored-user";

// A response schema accepts whatever its column can hold, even what the form forbids; a request schema keeps the form's rules.

// The shape ShoppingListItemDto serializes: Jackson sends every key, unset ones as null.
const storedListItem = {
  id: "7c1e2a4b-3d5f-4a6b-8c9d-0e1f2a3b4c5d",
  shoppingListId: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
  ean: "3850123456789",
  brand: "Dukat",
  name: "Mlijeko 2,8% m.m.",
  quantity: "1",
  unit: "L",
  amount: 2,
  isChecked: false,
  chainCode: "konzum",
  avgPrice: 1.29,
  storePrice: 1.19,
  createdAt: "2026-11-03T09:15:00",
  updatedAt: "2026-11-03T09:15:00",
  updatedByUserId: null,
};

describe("shoppingListItemDtoSchema", () => {
  it("accepts an amount above the form limit, which the column allows", () => {
    const amount = MAX_SHOPPING_LIST_ITEM_AMOUNT + 1;

    const parsed = shoppingListItemDtoSchema.parse({
      ...storedListItem,
      amount,
    });

    expect(parsed.amount).toBe(amount);
  });

  it("accepts a list whose items include one above the form limit", () => {
    const list = {
      id: storedListItem.shoppingListId,
      title: "Tjedna kupnja",
      ownerId: null,
      linkAccess: null,
      myAccess: "EDIT",
      createdAt: "2026-11-03T09:00:00",
      updatedAt: "2026-11-03T09:15:00",
      items: [{ ...storedListItem, amount: 1500 }],
    };

    expect(shoppingListDtoSchema.safeParse(list).success).toBe(true);
  });

  it("accepts a plain item that no store sells", () => {
    const parsed = shoppingListItemDtoSchema.parse({
      ...storedListItem,
      ean: null,
      brand: null,
      quantity: null,
      unit: null,
      chainCode: null,
      avgPrice: null,
      storePrice: null,
    });

    expect(parsed.ean).toBeNull();
  });

  it("rejects a list that drops the owner-only keys instead of sending null", () => {
    const list = {
      id: storedListItem.shoppingListId,
      title: "Tjedna kupnja",
      myAccess: "SHOP",
      createdAt: "2026-11-03T09:00:00",
      updatedAt: "2026-11-03T09:15:00",
      items: [],
    };

    expect(shoppingListDtoSchema.safeParse(list).success).toBe(false);
  });
});

describe("shoppingListItemRequestSchema", () => {
  it("still lets a request leave out the catalog fields", () => {
    const parsed = shoppingListItemRequestSchema.parse({ name: "Kruh" });

    expect(parsed).toEqual({ name: "Kruh", amount: 1, isChecked: false });
  });
});

// The shape WatchlistWireFormatTest pins: Spring sends every key, unset times as null.
const storedWatchlistItem = {
  id: "0b3c6f1e-6f0a-4f4e-9d55-8f2d1c0a7b21",
  userId: "5a1d7c3e-2b4f-4e8a-a1c9-3f6e2d7b8c90",
  productApiId: "3850123456789",
  watchType: "PERCENTAGE",
  thresholdValue: 10,
  createdAt: "2026-11-03T09:15:00",
  updatedAt: "2026-11-03T09:15:00",
};

describe("watchlistItemDtoSchema", () => {
  it("accepts a stored item", () => {
    const parsed = watchlistItemDtoSchema.parse(storedWatchlistItem);

    expect(parsed.watchType).toBe(WatchType.percentage);
  });

  it("accepts a null update time, which its nullable column allows", () => {
    const parsed = watchlistItemDtoSchema.parse({
      ...storedWatchlistItem,
      updatedAt: null,
    });

    expect(parsed.updatedAt).toBeNull();
  });

  it("accepts a zero threshold, which the form forbids but the column allows", () => {
    const parsed = watchlistItemDtoSchema.parse({
      ...storedWatchlistItem,
      thresholdValue: 0,
    });

    expect(parsed.thresholdValue).toBe(0);
  });
});

describe("userDtoSchema", () => {
  it("accepts a username shorter than the form allows, which the column stores", () => {
    const parsed = userDtoSchema.parse({ ...storedUser, username: "a" });

    expect(parsed.username).toBe("a");
  });

  it("accepts an email the backend stored without a format check", () => {
    const parsed = userDtoSchema.parse({
      ...storedUser,
      email: "ana@localhost",
    });

    expect(parsed.email).toBe("ana@localhost");
  });
});

describe("userRequestSchema onboardingOutcome", () => {
  it.each(["completed", "skipped:0", "skipped:4", "skipped:999"])(
    "accepts %s",
    (onboardingOutcome) => {
      expect(userRequestSchema.safeParse({ onboardingOutcome }).success).toBe(
        true,
      );
    },
  );

  it.each(["skipped:1000", "skipped:", "skipped:x", "pending"])(
    "rejects %s, which the backend answers with a 400",
    (onboardingOutcome) => {
      expect(userRequestSchema.safeParse({ onboardingOutcome }).success).toBe(
        false,
      );
    },
  );
});
