"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@/i18n/navigation";
import { confirmSaved } from "@/lib/offline/queue/sending/confirm-saved";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";
import { wasDiscarded } from "@/lib/offline/queue/queue-state";
import { isLimitReached } from "@/lib/limits/limit-reached";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { shoppingListService } from "@/lib/api";
import type { ShoppingListDto } from "@/lib/api/schemas/lists/shopping-list";
import type { ProductResponse } from "@/lib/cijene-api/schemas";
import type {
  AddToListFormData,
  IProductPricing,
} from "@/features/products/typings/add-to-list";
import { buildShoppingListItemRequest } from "@/features/products/utils/shopping-list-item-request";
import { closeModalUrl, openModalUrl } from "@/lib/modal/modal-navigation";
import { stashModalError } from "@/lib/modal/modal-error-bus";

interface IUseAddToListSubmitProps {
  ean: string;
  /** The list the modal was opened from, kept when a failure reopens it. */
  preferredListId?: string;
  draftKey: string;
  product: ProductResponse | undefined;
  lists: ShoppingListDto[];
  pricing: IProductPricing;
  clearDraft: () => void;
  resetForm: () => void;
  /** Points the form at a list that now exists, so a retry cannot create another. */
  onListCreated: (listId: string) => void;
}

export function useAddToListSubmit({
  ean,
  preferredListId,
  draftKey,
  product,
  lists,
  pricing,
  clearDraft,
  resetForm,
  onListCreated,
}: IUseAddToListSubmitProps) {
  const t = useTranslations("products");
  const router = useRouter();
  const queryClient = useQueryClient();
  const changes = shoppingListService.useListChanges();

  async function resolveTargetList(data: AddToListFormData) {
    if (data.shoppingListId !== "new") {
      const selected = lists.find((list) => list.id === data.shoppingListId);
      return {
        id: data.shoppingListId,
        name: selected?.title ?? t("addToList.toast.fallbackListName"),
        entries: [],
      };
    }

    const title = data.customListTitle.trim();

    // A legacy draft can restore "new" with no title; refuse rather than file it on an unchosen list.
    if (!title) return null;

    // The list is queued first, so its item is sent after it even offline.
    const { listId, entry } = await changes.createList({ title });

    // Recorded before the add, so a retry after failure cannot create another empty list.
    onListCreated(listId);

    return { id: listId, name: title, entries: [entry] };
  }

  // Optimistic close: the modal closes immediately and reopens only on failure.
  async function onSubmit(data: AddToListFormData) {
    if (!product) return;
    closeModalUrl();

    let entries: IQueuedChange[] = [];
    try {
      const target = await resolveTargetList(data);

      if (!target) {
        toast.error(t("addToList.toast.pickList"));
        openModalUrl({ name: "add-to-list", ean, listId: preferredListId });
        return;
      }

      entries = target.entries;
      const { merged, entry } = await changes.addItem(
        target.id,
        buildShoppingListItemRequest(product, data, pricing),
      );
      await confirmSaved(queryClient, [...target.entries, entry]);

      clearDraft();
      resetForm();
      toast.success(
        merged
          ? t("addToList.toast.quantityIncreased", { name: target.name })
          : t("addToList.toast.added", { name: target.name }),
        {
          action: {
            label: t("addToList.toast.open"),
            onClick: () =>
              router.push(`/shopping-lists/${encodeURIComponent(target.id)}`),
          },
        },
      );
    } catch (error) {
      // A refused new list is gone, so the retry must create it again.
      if (entries.some((queued) => wasDiscarded(queued.id))) {
        onListCreated("new");
      }

      // The limit dialog explains it; the draft stays for when there is room again.
      if (isLimitReached(error)) return;

      // Refused at once, or not stored on the device; a refusal while waiting shows later as a red chip.
      stashModalError(draftKey, error);
      openModalUrl({ name: "add-to-list", ean, listId: preferredListId });
    }
  }

  return { onSubmit };
}
