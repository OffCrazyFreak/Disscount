"use client";

import { useTranslations } from "next-intl";
import { useIsMutating } from "@tanstack/react-query";

import { useNewestSavedDataAt } from "@/hooks/runtime/use-newest-saved-data-at";
import { isOfflineMutationKey } from "@/lib/offline/writes/offline-mutation-keys";
import { relativeDayOf } from "@/utils/format/date";

/** Waiting changes come first, because they are lost if the app is cleared before it reconnects. */
export default function OfflineIndicatorMessage() {
  const t = useTranslations("common");
  const savedAt = useNewestSavedDataAt();
  const pendingWrites = useIsMutating({
    predicate: (mutation) => isOfflineMutationKey(mutation.options.mutationKey),
  });

  if (pendingWrites > 0) {
    return t("offline.indicatorPending", { count: pendingWrites });
  }

  if (savedAt === 0) return t("offline.indicator");

  return t("offline.indicatorSavedAt", {
    day: relativeDayOf(savedAt),
    savedAt: new Date(savedAt),
  });
}
