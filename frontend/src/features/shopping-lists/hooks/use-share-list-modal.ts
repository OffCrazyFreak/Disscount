"use client";

import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";

import { shoppingListService } from "@/lib/api";
import { isDeadListLink } from "@/lib/api/shopping-lists/is-dead-list-link";
import type { LinkAccess } from "@/lib/api/types";
import { shareOrCopy } from "@/utils/browser/share";
import { useListShareText } from "@/features/shopping-lists/hooks/use-list-share-text";
import { shareListUrl } from "@/features/shopping-lists/utils/shopping-list-links";
import { useOnlineStatus } from "@/hooks/runtime/use-online-status";
import { useListHasPendingChanges } from "@/lib/offline/list-queue/use-queued-changes";

/** Saves on change because there is nothing to confirm: the URL exists either way. */
export function useShareListModal(id: string) {
  const t = useTranslations("shoppingLists");
  const locale = useLocale();
  const isOnline = useOnlineStatus();
  const listShareText = useListShareText();

  const listQuery = shoppingListService.useGetShoppingListById(id);
  const changes = shoppingListService.useListChanges();

  // A failed refetch keeps the cached list; only a 404 means it is gone, as on the list page.
  const shoppingList = isDeadListLink(listQuery.error)
    ? null
    : (listQuery.data ?? null);

  // No local mirror: the queued change is written to the cache at once, so it is already correct here.
  const linkAccess: LinkAccess = shoppingList?.linkAccess ?? "NONE";

  // Not built during render, because appUrl() can throw and would take the whole modal down.
  const canShareLink = linkAccess !== "NONE";

  // Offline the change waits in the queue, so the controls stay usable instead of stuck disabled.
  const isSaving = useListHasPendingChanges(id) && isOnline;

  function setLinkAccess(next: LinkAccess) {
    if (!shoppingList || next === linkAccess || isSaving) return;

    // PUT carries the whole request, so the current title rides along or the server would reject it as blank.
    changes
      .updateList(id, { title: shoppingList.title, linkAccess: next })
      .then(
        // The toast has its own live region, so the modal does not announce success twice.
        () => toast.success(t("shareModal.settingsUpdatedToast")),
        () => toast.error(t("shareModal.settingsFailedToast")),
      );
  }

  // No pending state, because shareOrCopy documents why a flag cleared on completion strands the button spinning.
  async function handleLinkShare() {
    if (!canShareLink || !shoppingList) return;

    try {
      const outcome = await shareOrCopy({
        title: shoppingList.title,
        url: shareListUrl(shoppingList.id, locale),
      });

      if (outcome === "copied") toast.success(t("shareModal.linkCopiedToast"));
      if (outcome === "failed") toast.error(t("shareModal.failedToast"));
    } catch {
      toast.error(t("shareModal.failedToast"));
    }
  }

  async function handleTextShare() {
    if (!shoppingList) return;

    try {
      // Text only, because a url would make shareOrCopy's clipboard fallback copy a bare link.
      const outcome = await shareOrCopy({
        title: shoppingList.title,
        text: listShareText(shoppingList),
      });

      if (outcome === "copied") toast.success(t("shareModal.textCopiedToast"));
      if (outcome === "failed") toast.error(t("shareModal.failedToast"));
    } catch {
      // appUrl() can throw on a bad NEXT_PUBLIC_APP_URL, and onClick never awaits, so the failure would be invisible.
      toast.error(t("shareModal.failedToast"));
    }
  }

  return {
    shoppingList,
    isLoading: listQuery.isLoading,
    linkAccess,
    setLinkAccess,
    isSaving,
    isOffline: !isOnline,
    canShareLink,
    handleLinkShare,
    handleTextShare,
  };
}
