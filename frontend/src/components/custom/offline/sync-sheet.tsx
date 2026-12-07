"use client";

import { useSyncExternalStore } from "react";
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

/** Opened from a red "Nije spremljeno" chip. */
export default function SyncSheet() {
  const t = useTranslations("common.offline.syncSheet");
  const { isSheetOpen } = useSyncExternalStore(
    subscribeSyncUi,
    getSyncUi,
    getServerSyncUi,
  );
  // Waiting changes send themselves; only a refused one needs the user to decide.
  const refused = useQueuedChanges().filter(
    (entry) => entry.status === "failed",
  );

  return (
    <SheetShell
      open={isSheetOpen}
      onOpenChange={(open) => !open && closeSyncSheet()}
      title={t("title")}
      description={t("description")}
      showCloseButton
    >
      {refused.length === 0 && (
        <p className="py-3 text-sm text-muted-foreground">{t("empty")}</p>
      )}

      {refused.length > 0 && (
        <ul>
          {refused.map((entry) => (
            <QueuedChangeRow key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
    </SheetShell>
  );
}
