"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { isSharedList } from "@/lib/api/shopping-lists/shared-list-polling";
import type { ShoppingListDto } from "@/lib/api/types";
import { laneOf } from "@/lib/offline/list-queue/queued-change";
import {
  getQueuedChanges,
  lastSentToLane,
} from "@/lib/offline/list-queue/queue-state";

function laneChanges(lane: string) {
  return getQueuedChanges().filter((entry) => entry.lane === lane);
}

interface IShoppingListUpdateStatusProps {
  shoppingList: ShoppingListDto;
  fetchedAt: number;
}

/** A poll rewrites the list with no action of theirs, so tell screen reader users someone changed it. */
export default function ShoppingListUpdateStatus({
  shoppingList,
  fetchedAt,
}: IShoppingListUpdateStatusProps) {
  const t = useTranslations("shoppingListDetail");
  const regionRef = useRef<HTMLParagraphElement>(null);
  const lastVersionRef = useRef<{
    id: string;
    updatedAt: string;
    fetchedAt: number;
    hadPendingWrites: boolean;
  }>(null);

  const { id, updatedAt } = shoppingList;
  const isShared = isSharedList(shoppingList);
  const message = t("updatedByOthers");

  useEffect(() => {
    const lastVersion = lastVersionRef.current;
    const lane = laneOf({ kind: "listDelete", listId: id });

    // Recorded even for the same version, so a settled write stops counting; fetch time avoids misattribution.
    lastVersionRef.current = {
      id,
      updatedAt,
      fetchedAt,
      hadPendingWrites: laneChanges(lane).some(
        (entry) => entry.status === "pending",
      ),
    };
    const isNewVersion =
      lastVersion?.id === id && lastVersion.updatedAt !== updatedAt;
    if (!isNewVersion || !isShared) return;

    // Our own writes bump updatedAt too, and announcing those would echo every tick back.
    const wroteSinceLastVersion =
      (lastSentToLane(lane) ?? 0) >= lastVersion.fetchedAt ||
      laneChanges(lane).some(
        (entry) => entry.queuedAt >= lastVersion.fetchedAt,
      );
    if (lastVersion.hadPendingWrites || wroteSinceLastVersion) return;

    // Replacing the text node makes a second identical announcement count as a change to the live region.
    regionRef.current?.replaceChildren(message);
  }, [id, updatedAt, fetchedAt, isShared, message]);

  return (
    <p ref={regionRef} role="status" aria-live="polite" className="sr-only" />
  );
}
