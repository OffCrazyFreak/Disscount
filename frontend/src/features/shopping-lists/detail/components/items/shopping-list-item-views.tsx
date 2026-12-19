"use client";

import { useState } from "react";

import { Card } from "@/components/ui/card";
import AisleOrderButton from "@/features/shopping-lists/detail/components/aisles/aisle-order-button";
import ShoppingListAisleGroups from "@/features/shopping-lists/detail/components/aisles/shopping-list-aisle-groups";
import ShoppingListItemRows, {
  type IShoppingListItemRowsProps,
} from "@/features/shopping-lists/detail/components/items/shopping-list-item-rows";
import ShoppingListViewPicker from "@/features/shopping-lists/detail/components/items/shopping-list-view-picker";
import StoreGroupHeader from "@/features/shopping-lists/detail/components/items/store-group-header";
import { groupItemsByStore } from "@/features/shopping-lists/detail/utils/stores/group-items-by-store";
import type { ShoppingListDto } from "@/lib/api/types";
import type { ItemGrouping } from "@/typings/local-storage";
import {
  getShoppingListGrouping,
  setShoppingListGrouping,
} from "@/utils/browser/local-storage";
import { compareHr } from "@/utils/format/strings";

interface IShoppingListItemViewsProps {
  shoppingList: ShoppingListDto;
  itemAisles: Record<string, string>;
  /** Until prices arrive no item knows its cheapest chain or aisle, so nothing groups yet. */
  isPricesLoading: boolean;
  rowProps: Omit<IShoppingListItemRowsProps, "items">;
}

export default function ShoppingListItemViews({
  shoppingList,
  itemAisles,
  isPricesLoading,
  rowProps,
}: IShoppingListItemViewsProps) {
  const listId = shoppingList.id;
  const [grouping, setGrouping] = useState(() =>
    getShoppingListGrouping(listId),
  );

  function changeGrouping(next: ItemGrouping) {
    setGrouping(next);
    setShoppingListGrouping(listId, next);
  }

  const byName = [...shoppingList.items].sort((a, b) =>
    compareHr(a.name, b.name),
  );

  function renderItems() {
    if (isPricesLoading || grouping === "name") {
      return (
        <Card className="p-4">
          <ShoppingListItemRows {...rowProps} items={byName} />
        </Card>
      );
    }

    if (grouping === "aisle") {
      return (
        <ShoppingListAisleGroups
          items={byName}
          aisleOrder={shoppingList.aisleOrder}
          itemAisles={itemAisles}
          rowProps={rowProps}
        />
      );
    }

    return groupItemsByStore({
      items: shoppingList.items,
      cheapestStores: rowProps.cheapestStores,
      storePrices: rowProps.storePrices,
    }).map((group) => (
      <Card key={group.chain ?? "other"} className="p-4">
        <StoreGroupHeader group={group} />
        <ShoppingListItemRows {...rowProps} items={group.items} />
      </Card>
    ));
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end gap-2">
        <ShoppingListViewPicker grouping={grouping} onChange={changeGrouping} />

        {/* The order is the list's, so only those who may edit the list may change it. */}
        {grouping === "aisle" && rowProps.canEditItems && (
          <AisleOrderButton shoppingList={shoppingList} />
        )}
      </div>

      {renderItems()}
    </div>
  );
}
