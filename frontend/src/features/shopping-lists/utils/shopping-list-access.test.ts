import { describe, expect, it } from "vitest";

import { resolveShoppingListAccess } from "@/features/shopping-lists/utils/shopping-list-access";

describe("resolveShoppingListAccess", () => {
  it("gives the owner every right, sharing included", () => {
    expect(resolveShoppingListAccess("OWNER")).toEqual({
      isOwner: true,
      canCheck: true,
      canEditItems: true,
      canManageShare: true,
    });
  });

  it("lets an editor change items but not the share", () => {
    expect(resolveShoppingListAccess("EDIT")).toEqual({
      isOwner: false,
      canCheck: true,
      canEditItems: true,
      canManageShare: false,
    });
  });

  it("lets a shopper only tick items off", () => {
    expect(resolveShoppingListAccess("SHOP")).toEqual({
      isOwner: false,
      canCheck: true,
      canEditItems: false,
      canManageShare: false,
    });
  });

  it("leaves a viewer, or a list whose access is not known yet, read only", () => {
    const readOnly = {
      isOwner: false,
      canCheck: false,
      canEditItems: false,
      canManageShare: false,
    };

    expect(resolveShoppingListAccess("VIEW")).toEqual(readOnly);
    expect(resolveShoppingListAccess("NONE")).toEqual(readOnly);
    expect(resolveShoppingListAccess(undefined)).toEqual(readOnly);
  });
});
