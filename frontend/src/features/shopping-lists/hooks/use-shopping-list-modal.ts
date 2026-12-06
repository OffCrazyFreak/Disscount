import { onlineManager } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { shoppingListService } from "@/lib/api";
import type { ShoppingListDto, ShoppingListRequest } from "@/lib/api/types";
import { stashModalError } from "@/lib/modal/modal-error-bus";
import { isLimitReached } from "@/lib/limits/limit-reached";
import { closeModalUrl, openModalUrl } from "@/lib/modal/modal-navigation";
import { removeFormDraft } from "@/utils/browser/local-storage";

interface IUseShoppingListModalProps {
  shoppingList?: ShoppingListDto | null;
  draftKey: string;
}

export function useShoppingListModal({
  shoppingList,
  draftKey,
}: IUseShoppingListModalProps) {
  const t = useTranslations("shoppingLists");

  const changes = shoppingListService.useListChanges();

  // Optimistic close: the modal closes immediately and reopens only on failure.
  async function onSubmit(data: ShoppingListRequest) {
    closeModalUrl();

    // The change is sent when the signal is back, so say so now.
    if (!onlineManager.isOnline()) {
      toast.info(t("listModal.offlineToast"));
    }

    try {
      if (shoppingList) {
        await changes.updateList(shoppingList.id, data);
        toast.success(t("listModal.updatedToast"));
      } else {
        await changes.createList(data);
        toast.success(t("listModal.createdToast"));
      }

      removeFormDraft(draftKey);
    } catch (error) {
      // The limit dialog explains it; the draft stays for when there is room again.
      if (isLimitReached(error)) return;

      stashModalError(draftKey, error);
      openModalUrl(
        shoppingList
          ? { name: "shopping-list", action: "edit", id: shoppingList.id }
          : { name: "shopping-list", action: "new" },
      );
    }
  }

  return { onSubmit };
}
