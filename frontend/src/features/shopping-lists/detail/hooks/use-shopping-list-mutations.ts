import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { shoppingListService } from "@/lib/api";
import { problemMessage } from "@/lib/api/problem-details";
import type { ShoppingListDto as ShoppingList } from "@/lib/api/types";
import {
  openModalUrl,
  type IOpenModalOptions,
} from "@/lib/modal/modal-navigation";

export function useShoppingListMutations(
  listId: string,
  shoppingList?: ShoppingList,
) {
  const t = useTranslations("shoppingListDetail");
  const router = useRouter();

  const changes = shoppingListService.useListChanges();
  const [isDeleting, setIsDeleting] = useState(false);

  // Leaves at once: the delete waits in the queue, and the index already hides the list.
  const confirmDelete = async () => {
    setIsDeleting(true);
    try {
      await changes.deleteList(listId);
      toast.success(t("toasts.listDeleted"));
      router.push("/shopping-lists");
    } catch (error) {
      toast.error(problemMessage(error, t("toasts.listDeleteFailed")));
    } finally {
      setIsDeleting(false);
    }
  };

  /** Opens the options modal because guessing what a copy carries was wrong for shopping a list again. */
  function handleCopy(options?: IOpenModalOptions) {
    if (!shoppingList) return;

    openModalUrl(
      { name: "shopping-list", action: "copy", id: shoppingList.id },
      options,
    );
  }

  return {
    isDeleting,
    confirmDelete,
    handleCopy,
  };
}
