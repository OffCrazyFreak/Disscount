"use client";

import { useQueryClient } from "@tanstack/react-query";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { useUser } from "@/context/user-context";
import { confirmSaved } from "@/lib/offline/queue/sending/confirm-saved";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";
import { wasDiscarded } from "@/lib/offline/queue/queue-state";
import { isLimitReached } from "@/lib/limits/limit-reached";
import { useRouter } from "@/i18n/navigation";
import { shoppingListService } from "@/lib/api";
import { closeModalUrl, openModalUrl } from "@/lib/modal/modal-navigation";
import { stashModalError } from "@/lib/modal/modal-error-bus";
import { useModalError } from "@/hooks/state/use-modal-error";
import { useFormDraft } from "@/hooks/state/use-form-draft";
import {
  getFormDraft,
  removeFormDraft,
  setFormDraft,
} from "@/utils/browser/local-storage";
import {
  type AddToListFormData,
  addToListFormSchema,
} from "@/features/products/typings/add-to-list";
import { useSelectedShoppingList } from "@/features/products/hooks/add-to-list/use-selected-shopping-list";
import { MAX_SHOPPING_LIST_ITEM_NAME_LENGTH } from "@/constants/shopping-list";
import { nameKey } from "@/lib/api/shopping-lists/item-merge";

const EMPTY_FORM_VALUES: AddToListFormData = {
  shoppingListId: "",
  customListTitle: "",
  amount: "1",
  isChecked: false,
  chainCode: null,
};

// One draft per item, matched the way items merge, so a list picked for one name never preselects itself for another.
function draftKeyFor(itemName: string) {
  return `add-plain-item.${nameKey(itemName)}`;
}

export function useAddPlainItemForm(open: boolean, initialName: string) {
  const t = useTranslations("products");
  const router = useRouter();
  const { user } = useUser();
  const draftKey = draftKeyFor(initialName);
  // The name can arrive from the URL, which no input maxLength guards.
  const startName = initialName.slice(0, MAX_SHOPPING_LIST_ITEM_NAME_LENGTH);
  const [name, setName] = useState(startName);

  const form = useForm<AddToListFormData>({
    resolver: zodResolver(addToListFormSchema),
    mode: "onTouched",
    defaultValues: EMPTY_FORM_VALUES,
  });
  // Read once on mount, as add to list does.
  const [restoredListId] = useState(() => {
    const drafted = getFormDraft(draftKey)?.values.shoppingListId;

    return typeof drafted === "string" ? drafted : null;
  });
  const selection = useSelectedShoppingList(
    form,
    undefined,
    !!user,
    restoredListId,
  );
  // Gated until lists load, so the auto-selected default isn't drafted as a change.
  const isFormReady = open && !selection.isLoadingLists;
  const { restored, clearDraft, flushDraft } = useFormDraft({
    draftKey,
    form,
    enabled: isFormReady,
    validateRestored: ["customListTitle"],
  });
  // Same gate: restoring the draft resets the form, which would wipe an error shown earlier.
  useModalError(isFormReady, draftKey, form);
  const queryClient = useQueryClient();
  const changes = shoppingListService.useListChanges();

  function resetForm() {
    clearDraft();
    setName(startName);
    selection.resetSelection();
    form.reset(EMPTY_FORM_VALUES);
  }

  /** A failure reopens the modal for the submitted name, which the user may have edited. */
  function saveDraftFor(itemName: string) {
    flushDraft();
    const submittedKey = draftKeyFor(itemName);
    const draft = getFormDraft(draftKey);
    if (submittedKey === draftKey) return;
    // No draft means the defaults were kept, so an older draft for that name must not win.
    if (draft) setFormDraft(submittedKey, draft.values);
    else removeFormDraft(submittedKey);
  }

  async function resolveList(data: AddToListFormData, itemName: string) {
    if (data.shoppingListId !== "new") {
      return { listId: data.shoppingListId, entries: [] };
    }

    const created = await changes.createList({
      title: data.customListTitle.trim(),
    });
    // A failed item add retries into this list instead of creating another one.
    form.setValue("shoppingListId", created.listId, { shouldDirty: true });
    saveDraftFor(itemName);
    return { listId: created.listId, entries: [created.entry] };
  }

  async function onSubmit(data: AddToListFormData) {
    const itemName = name.trim();
    if (!itemName) return;

    const existingList = selection.selectedList;
    const listTitle =
      data.shoppingListId === "new"
        ? data.customListTitle.trim()
        : (existingList?.title ?? t("addToList.toast.fallbackListName"));

    // Optimistic close because an offline add pauses; drafted first so a failure reopens intact.
    saveDraftFor(itemName);
    closeModalUrl();

    let entries: IQueuedChange[] = [];
    try {
      const resolved = await resolveList(data, itemName);
      const { listId } = resolved;
      entries = resolved.entries;
      const { merged, entry } = await changes.addItem(listId, {
        name: itemName,
        amount: Number.parseInt(data.amount, 10),
        isChecked: false,
      });
      await confirmSaved(queryClient, [...entries, entry]);

      clearDraft();
      removeFormDraft(draftKeyFor(itemName));
      toast.success(
        merged
          ? t("addPlainItem.toast.quantityIncreased", { name: listTitle })
          : t("addPlainItem.toast.added", { name: listTitle }),
        {
          action: {
            label: t("addToList.toast.open"),
            onClick: () =>
              router.push(`/shopping-lists/${encodeURIComponent(listId)}`),
          },
        },
      );
    } catch (error) {
      // A refused new list is gone, so the retry must create it again.
      if (entries.some((entry) => wasDiscarded(entry.id))) {
        form.setValue("shoppingListId", "new", { shouldDirty: true });
        saveDraftFor(itemName);
      }

      // The limit dialog explains it; the draft stays for when there is room again.
      if (isLimitReached(error)) return;

      // The close's cleanup flush already ran, so this removal is not written back over.
      const submittedKey = draftKeyFor(itemName);
      if (submittedKey !== draftKey) removeFormDraft(draftKey);
      stashModalError(submittedKey, error);
      openModalUrl({ name: "add-plain-item", itemName });
    }
  }

  return {
    form,
    name,
    setName,
    isNameEdited: name !== startName,
    selection,
    restored,
    resetForm,
    onSubmit,
  };
}
