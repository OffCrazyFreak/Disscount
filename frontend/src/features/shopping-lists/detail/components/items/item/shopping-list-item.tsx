import type { RefObject } from "react";

import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

import type { ShoppingListItemDto } from "@/lib/api/types";
import RemoveItemButton from "@/features/shopping-lists/detail/components/items/item/remove-item-button";
import ItemAmountControls from "@/features/shopping-lists/detail/components/items/item/item-amount-controls";
import ItemPriceDisplay from "@/features/shopping-lists/detail/components/items/item/item-price-display";
import ItemCheckBox from "@/features/shopping-lists/detail/components/items/item/item-check-box";
import ItemName from "@/features/shopping-lists/detail/components/items/item/item-name";
import QueuedChangeChip from "@/components/custom/offline/queued-change-chip";
import {
  useHasRefusedChange,
  useHasRefusedDelete,
} from "@/lib/offline/queue/use-queued-changes";
import RenamePlainItemButton from "@/features/shopping-lists/detail/components/items/plain-item/rename-plain-item-button";
import ItemStoreCell from "@/features/shopping-lists/detail/components/items/item/item-store-cell";
import ItemPhoto from "@/features/shopping-lists/detail/components/items/item/item-photo";
import type { IShoppingListItemUpdate } from "@/features/shopping-lists/detail/typings/shopping-list-item-types";
import type { ItemPriceState } from "@/features/shopping-lists/detail/utils/item-price-state";
import { useStoreSelectFocusHandoff } from "@/features/shopping-lists/detail/hooks/use-store-select-focus-handoff";

interface IShoppingListItemProps {
  item: ShoppingListItemDto;
  onUpdate: (updatedItem: IShoppingListItemUpdate) => void;
  onDelete: () => void;
  cheapestStore?: string;
  averagePrice?: number;
  storePrices: Record<string, number>;
  priceState: ItemPriceState;
  isFirst: boolean;
  isLast: boolean;
  showSeparator: boolean;
  canCheck: boolean;
  canEditItems: boolean;
  lostFocusItemIdRef: RefObject<string | null>;
}

// A refused delete leaves the row on screen, faded, until the change is discarded.
function rowClassName(isRefusedDelete: boolean) {
  return cn(
    "relative isolate flex flex-wrap items-center justify-between gap-6 py-1 sm:flex-nowrap",
    isRefusedDelete && "opacity-60",
  );
}

export default function ShoppingListItem({
  item,
  onUpdate,
  onDelete,
  cheapestStore,
  averagePrice,
  storePrices,
  priceState,
  isFirst,
  isLast,
  showSeparator,
  canCheck,
  canEditItems,
  lostFocusItemIdRef,
}: IShoppingListItemProps) {
  const rememberFocusOnUnmount = useStoreSelectFocusHandoff(
    item.id,
    priceState,
    lostFocusItemIdRef,
  );
  const hasRefusedChange = useHasRefusedChange(item.id);
  const isRefusedDelete = useHasRefusedDelete(item.id);

  return (
    <>
      <div className={rowClassName(isRefusedDelete)}>
        <div className="flex items-center gap-4 w-full sm:w-auto">
          <ItemCheckBox
            item={item}
            onUpdate={onUpdate}
            canCheck={canCheck}
            cheapestStore={cheapestStore}
          />
          <ItemPhoto item={item} />
          <ItemName item={item} isFirst={isFirst} isLast={isLast} />
          <QueuedChangeChip isRefused={hasRefusedChange} />
          <RenamePlainItemButton
            item={item}
            canRename={canEditItems}
            onUpdate={onUpdate}
          />

          {canEditItems && (
            <RemoveItemButton
              visibilityClassName="relative z-20 sm:hidden"
              onDelete={onDelete}
            />
          )}
        </div>

        <div className="flex flex-shrink-0 items-center justify-between gap-8 w-full sm:w-auto">
          <div className="flex sm:items-center justify-between gap-4 flex-col sm:flex-row w-full">
            <div className="flex items-center justify-between gap-6">
              <ItemPriceDisplay
                item={item}
                averagePrice={averagePrice}
                isPriceLoading={priceState === "loading"}
                onUpdate={onUpdate}
                canCheck={canCheck}
              />

              <ItemAmountControls
                item={item}
                onUpdate={onUpdate}
                canEdit={canEditItems}
              />
            </div>

            <ItemStoreCell
              item={item}
              onUpdate={onUpdate}
              priceState={priceState}
              cheapestStore={cheapestStore}
              averagePrice={averagePrice}
              storePrices={storePrices}
              canCheck={canCheck}
              unavailableSelectRef={rememberFocusOnUnmount}
            />
          </div>

          {canEditItems && (
            <RemoveItemButton
              visibilityClassName="relative z-20 hidden sm:flex"
              onDelete={onDelete}
            />
          )}
        </div>
      </div>

      {showSeparator && <Separator className="my-2" />}
    </>
  );
}
