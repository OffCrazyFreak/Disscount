import { useRef } from "react";
import { onlineManager, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { shoppingListService } from "@/lib/api";
import { confirmSaved } from "@/lib/offline/queue/sending/confirm-saved";
import { isLimitReached } from "@/lib/limits/limit-reached";
import type { ShoppingListDto, ShoppingListRequest } from "@/lib/api/types";
import { stashModalError } from "@/lib/modal/modal-error-bus";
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

  const queryClient = useQueryClient();
  const changes = shoppingListService.useListChanges();

  // Storing takes a moment, and a second Enter in it would create a second list.
  const isSubmittingRef = useRef(false);

  // Optimistic close: the modal closes immediately and reopens only on failure.
  async function onSubmit(data: ShoppingListRequest) {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    closeModalUrl();

    // The change is sent when the signal is back, so say so now.
    if (!onlineManager.isOnline()) {
      toast.info(t("listModal.offlineToast"));
    }

    try {
      if (shoppingList) {
        const entry = await changes.updateList(shoppingList.id, data);
        await confirmSaved(queryClient, [entry]);
        toast.success(t("listModal.updatedToast"));
      } else {
        const { entry } = await changes.createList(data);
        await confirmSaved(queryClient, [entry]);
        toast.success(t("listModal.createdToast"));
      }

      removeFormDraft(draftKey);
    } catch (error) {
      // The limit dialog explains it; the draft stays for when there is room again.
      if (isLimitReached(error)) return;

      // Refused at once, or not stored on the device; a refusal while waiting shows later as a red chip.
      stashModalError(draftKey, error);
      openModalUrl(
        shoppingList
          ? { name: "shopping-list", action: "edit", id: shoppingList.id }
          : { name: "shopping-list", action: "new" },
      );
    } finally {
      isSubmittingRef.current = false;
    }
  }

  return { onSubmit };
}
