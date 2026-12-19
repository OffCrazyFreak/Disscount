"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";

import SheetShell from "@/components/custom/modal/sheet/sheet-shell";
import QueuedChangeRow from "@/components/custom/offline/queued-change-row";
import RefusedPhotoRow from "@/components/custom/offline/refused-photo-row";
import { refreshRefusedPhotos } from "@/lib/offline/card-photos/card-photo-outbox";
import { useRefusedPhotos } from "@/lib/offline/card-photos/use-refused-photos";
import { useQueuedChanges } from "@/lib/offline/queue/use-queued-changes";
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
  const refusedPhotos = useRefusedPhotos();
  const hasRefused = refused.length > 0 || refusedPhotos.length > 0;

  // Another tab may have refused a photo since the last replay here.
  useEffect(() => {
    if (isSheetOpen) void refreshRefusedPhotos().catch(() => undefined);
  }, [isSheetOpen]);

  // Once the last refused change is discarded, nothing here needs the user any more.
  useEffect(() => {
    if (isSheetOpen && !hasRefused) closeSyncSheet();
  }, [isSheetOpen, hasRefused]);

  return (
    <SheetShell
      open={isSheetOpen}
      onOpenChange={(open) => !open && closeSyncSheet()}
      title={t("title")}
      description={t("description")}
      showCloseButton
    >
      <ul>
        {refused.map((entry) => (
          <QueuedChangeRow key={entry.id} entry={entry} />
        ))}
        {refusedPhotos.map((photo) => (
          <RefusedPhotoRow key={photo.key} photo={photo} />
        ))}
      </ul>
    </SheetShell>
  );
}
