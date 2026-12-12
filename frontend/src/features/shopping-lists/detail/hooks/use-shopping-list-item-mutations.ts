import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { shoppingListService } from "@/lib/api";
import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import type {
  ShoppingListDto as ShoppingList,
  ShoppingListItemDto,
  ShoppingListItemPatchRequest,
} from "@/lib/api/types";
import type { IShoppingListItemUpdate } from "@/features/shopping-lists/detail/typings/shopping-list-item-types";

/** Only what differs, so a tick sent later cannot undo a rename someone made meanwhile. */
function changedFields(
  item: ShoppingListItemDto,
  next: ShoppingListItemPatchRequest,
): ShoppingListItemPatchRequest {
  return Object.fromEntries(
    Object.entries(next).filter(
      ([key, value]) =>
        value !== undefined && item[key as keyof ShoppingListItemDto] !== value,
    ),
  );
}

export function useShoppingListItemMutations(
  listId: string,
  averagePrices: Record<string, number>,
  storePrices: Record<string, Record<string, number>>,
) {
  const t = useTranslations("shoppingListDetail");
  const queryClient = useQueryClient();
  const changes = shoppingListService.useListChanges();

  const queryKey = SHOPPING_LIST_QUERY_KEYS.byId(listId);

  const handleUpdateItem = async (
    itemId: string,
    updatedItem: IShoppingListItemUpdate,
  ) => {
    const shoppingList = queryClient.getQueryData<ShoppingList>(queryKey);
    const item = shoppingList?.items?.find((i) => i.id === itemId);
    if (!item || updatedItem.amount < 1) return;

    // Captured at the moment of ticking, so resolved here where the price maps live.
    const data: ShoppingListItemPatchRequest = { ...updatedItem };

    if (updatedItem.isChecked) {
      const avgPrice = averagePrices[item.id];
      if (avgPrice !== undefined) data.avgPrice = avgPrice;

      const storePrice =
        updatedItem.chainCode && storePrices[item.id]?.[updatedItem.chainCode];
      if (storePrice) data.storePrice = storePrice;
    } else if (item.ean) {
      // A capture would otherwise survive the uncheck; a typed plain item price stays.
      data.avgPrice = null;
      data.storePrice = null;
    }

    const patch = changedFields(item, data);
    if (Object.keys(patch).length === 0) return;

    await changes.updateItem(listId, itemId, patch);
  };

  const handleDeleteItem = async (itemId: string) => {
    await changes.deleteItem(listId, itemId);
    toast.success(t("toasts.itemDeleted"));
  };

  return {
    handleUpdateItem,
    handleDeleteItem,
  };
}
