"use client";

import { useRef } from "react";
import ShoppingListItemViews from "@/features/shopping-lists/detail/components/items/shopping-list-item-views";
import ShoppingListPriceStatus from "@/features/shopping-lists/detail/components/items/shopping-list-price-status";
import type { ItemPriceState } from "@/features/shopping-lists/detail/utils/item-price-state";
import { focusStoreSelect } from "@/features/shopping-lists/detail/utils/stores/store-select-focus";
import type { ShoppingListDto as ShoppingList } from "@/lib/api/types";
import { useShoppingListItemMutations } from "@/features/shopping-lists/detail/hooks/use-shopping-list-item-mutations";
import { resolveShoppingListAccess } from "@/features/shopping-lists/utils/shopping-list-access";
import ShoppingListItemsEmpty from "@/features/shopping-lists/detail/components/items/shopping-list-items-empty";
import ShoppingListQuickAdd from "@/features/shopping-lists/detail/components/items/shopping-list-quick-add";

interface IShoppingListItemsProps {
  shoppingList: ShoppingList;
  cheapestStores: Record<string, string>;
  /** Until prices arrive no item knows its cheapest chain, so nothing groups yet. */
  isPricesLoading: boolean;
  averagePrices: Record<string, number>;
  storePrices: Record<string, Record<string, number>>;
  priceStates: Record<string, ItemPriceState>;
  /** Item id to aisle id, for products a checked label or sure guess places. */
  itemAisles: Record<string, string>;
  isRetryingPrices: boolean;
  onRetryPrices: () => Promise<boolean>;
}

export default function ShoppingListItems({
  shoppingList,
  cheapestStores,
  isPricesLoading,
  averagePrices,
  storePrices,
  priceStates,
  itemAisles,
  isRetryingPrices,
  onRetryPrices,
}: IShoppingListItemsProps) {
  const { canCheck, canEditItems, isOwner } = resolveShoppingListAccess(
    shoppingList.myAccess,
  );

  const { handleUpdateItem, handleDeleteItem } = useShoppingListItemMutations(
    shoppingList.id,
    averagePrices,
    storePrices,
  );

  const lostFocusItemIdRef = useRef<string | null>(null);
  const sectionRef = useRef<HTMLDivElement>(null);

  const rowProps = {
    cheapestStores,
    averagePrices,
    storePrices,
    priceStates,
    onUpdate: handleUpdateItem,
    onDelete: handleDeleteItem,
    canCheck,
    canEditItems,
    lostFocusItemIdRef,
  };

  const failedPriceItemIds = shoppingList.items
    .filter((item) => priceStates[item.id] === "failed")
    .map((item) => item.id);

  // A row without prices explains the retry; with none left, the tab panel or lone section takes focus.
  function focusRetriedItem(retriedItemIds: readonly string[]) {
    const unpriced = retriedItemIds.filter((id) => priceStates[id] !== "ready");
    if (!focusStoreSelect(unpriced.length > 0 ? unpriced : retriedItemIds)) {
      const panel =
        sectionRef.current?.closest<HTMLElement>('[role="tabpanel"]');
      (panel ?? sectionRef.current)?.focus();
    }
  }

  return (
    <div ref={sectionRef} tabIndex={-1} className="space-y-3 outline-none">
      <ShoppingListPriceStatus
        failedItemIds={failedPriceItemIds}
        isRetrying={isRetryingPrices}
        onRetry={onRetryPrices}
        onRetryFocusLost={focusRetriedItem}
      />

      {/* Only the owner can add items, matching the backend's rule. */}
      {isOwner && <ShoppingListQuickAdd listId={shoppingList.id} />}

      {shoppingList.items.length === 0 ? (
        <ShoppingListItemsEmpty isOwner={isOwner} />
      ) : (
        <ShoppingListItemViews
          shoppingList={shoppingList}
          itemAisles={itemAisles}
          isPricesLoading={isPricesLoading}
          rowProps={rowProps}
        />
      )}
    </div>
  );
}
