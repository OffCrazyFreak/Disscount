"use client";

import { useSyncExternalStore } from "react";
import { useIsMutating } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import SheetShell from "@/components/custom/modal/sheet/sheet-shell";
import QueuedChangeRow from "@/components/custom/offline/queued-change-row";
import { useQueuedChanges } from "@/lib/offline/list-queue/use-queued-changes";
import {
  closeSyncSheet,
  getServerSyncUi,
  getSyncUi,
  subscribeSyncUi,
} from "@/lib/offline/sync/sync-ui-store";
import { isOfflineMutationKey } from "@/lib/offline/writes/offline-mutation-keys";

/** Opened from the amber bar's count or a red "Nije spremljeno" chip. */
export default function SyncSheet() {
  const t = useTranslations("common.offline.syncSheet");
  const { isSheetOpen } = useSyncExternalStore(
    subscribeSyncUi,
    getSyncUi,
    getServerSyncUi,
  );
  const changes = useQueuedChanges();
  // Card writes have their own "Čeka slanje" on the card, so here they are only counted.
  const waitingCardWrites = useIsMutating({
    predicate: (mutation) => isOfflineMutationKey(mutation.options.mutationKey),
  });

  const isEmpty = changes.length === 0 && waitingCardWrites === 0;

  return (
    <SheetShell
      open={isSheetOpen}
      onOpenChange={(open) => !open && closeSyncSheet()}
      title={t("title")}
      description={t("description")}
      showCloseButton
    >
      {isEmpty && (
        <p className="py-3 text-sm text-muted-foreground">{t("empty")}</p>
      )}

      {changes.length > 0 && (
        <ul>
          {changes.map((entry) => (
            <QueuedChangeRow key={entry.id} entry={entry} />
          ))}
        </ul>
      )}

      {waitingCardWrites > 0 && (
        <p className="border-t pt-3 text-sm text-muted-foreground">
          {t("cardWrites", { count: waitingCardWrites })}
        </p>
      )}
    </SheetShell>
  );
}
