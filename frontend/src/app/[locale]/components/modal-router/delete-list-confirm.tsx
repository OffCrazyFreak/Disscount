"use client";

import { useTranslations } from "next-intl";

import { ConfirmDialog } from "@/components/custom/modal/confirm-dialog";
import { useShoppingListActions } from "@/features/shopping-lists/detail/hooks/use-shopping-list-actions";
import type { ShoppingListDto } from "@/lib/api/types";

interface IDeleteListConfirmProps {
  shoppingList: ShoppingListDto;
  onDone: () => void;
}

/** Split out so the delete mutation is only instantiated once a list is pending. */
export default function DeleteListConfirm({
  shoppingList,
  onDone,
}: IDeleteListConfirmProps) {
  const t = useTranslations("shell");
  const { isDeleting, handleConfirmDelete } =
    useShoppingListActions(shoppingList);

  return (
    <ConfirmDialog
      isOpen
      onOpenChange={(open) => !open && onDone()}
      title={t("modalRouter.deleteList.title")}
      description={t("modalRouter.deleteList.description", {
        title: shoppingList.title,
      })}
      confirmLabel={t("modalRouter.deleteList.confirm")}
      variant="destructive"
      // Stays mounted until the request settles, so the rollback and toasts still have a live observer.
      onConfirm={async () => {
        await handleConfirmDelete();
        onDone();
      }}
      isLoading={isDeleting}
    />
  );
}
