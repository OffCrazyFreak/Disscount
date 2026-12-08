import type { Ref } from "react";

import type { ShoppingListItemDto } from "@/lib/api/types";
import ItemStoreSelect from "@/features/shopping-lists/detail/components/items/item/item-store-select";
import PlainItemStoreSelect from "@/features/shopping-lists/detail/components/items/plain-item/plain-item-store-select";
import type { IShoppingListItemUpdate } from "@/features/shopping-lists/detail/typings/shopping-list-item-types";
import type { ItemPriceState } from "@/features/shopping-lists/detail/utils/item-price-state";
import { STORE_SELECT_ITEM_ATTRIBUTE } from "@/features/shopping-lists/detail/utils/stores/store-select-focus";

interface IItemStoreCellProps {
  item: ShoppingListItemDto;
  onUpdate: (updatedItem: IShoppingListItemUpdate) => void;
  priceState: ItemPriceState;
  cheapestStore?: string;
  averagePrice?: number;
  storePrices: Record<string, number>;
  canCheck: boolean;
  unavailableSelectRef: Ref<HTMLButtonElement>;
}

// A plain item has no prices, so its select offers every chain without suggesting one.
export default function ItemStoreCell({
  item,
  onUpdate,
  priceState,
  cheapestStore,
  averagePrice,
  storePrices,
  canCheck,
  unavailableSelectRef,
}: IItemStoreCellProps) {
  if (!item.ean) {
    return (
      <PlainItemStoreSelect
        item={item}
        onUpdate={onUpdate}
        canCheck={canCheck}
      />
    );
  }

  return (
    <div {...{ [STORE_SELECT_ITEM_ATTRIBUTE]: item.id }} className="contents">
      <ItemStoreSelect
        item={item}
        onUpdate={onUpdate}
        priceState={priceState}
        cheapestStore={cheapestStore}
        averagePrice={averagePrice}
        storePrices={storePrices}
        canCheck={canCheck}
        unavailableSelectRef={unavailableSelectRef}
      />
    </div>
  );
}
