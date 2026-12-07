"use client";

import { useTranslations } from "next-intl";
import { useIsMutating } from "@tanstack/react-query";

import { useCurrentMinute } from "@/hooks/runtime/use-current-minute";
import { useNewestSavedDataAt } from "@/hooks/runtime/use-newest-saved-data-at";
import { usePendingChangeCount } from "@/lib/offline/list-queue/use-queued-changes";
import { isOfflineMutationKey } from "@/lib/offline/writes/offline-mutation-keys";
import { openSyncSheet } from "@/lib/offline/sync/sync-ui-store";
import { relativeDayOf } from "@/utils/format/date";

/** Waiting changes come first, because they are lost if the app is cleared before it reconnects. */
export default function OfflineIndicatorMessage() {
  const t = useTranslations("common");
  const savedAt = useNewestSavedDataAt();
  // Ticks while the bar is up, so "today" turns into "yesterday" at midnight.
  const now = useCurrentMinute();
  // Card writes still wait as paused mutations; list and watchlist changes wait in their own queue.
  const pendingWrites =
    useIsMutating({
      predicate: (mutation) =>
        isOfflineMutationKey(mutation.options.mutationKey),
    }) + usePendingChangeCount();

  if (pendingWrites > 0) {
    return (
      <button
        type="button"
        onClick={openSyncSheet}
        className="cursor-pointer underline underline-offset-2"
      >
        {t("offline.indicatorPending", { count: pendingWrites })}
      </button>
    );
  }

  if (savedAt === 0) return t("offline.indicator");

  return t("offline.indicatorSavedAt", {
    day: relativeDayOf(savedAt, now ?? new Date()),
    savedAt: new Date(savedAt),
  });
}
