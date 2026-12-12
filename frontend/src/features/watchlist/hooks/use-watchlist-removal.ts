"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { watchlistService } from "@/lib/api";
import { WatchlistItemDto } from "@/lib/api/types";

/** The same queued path as the product modal, so a removal made offline waits instead of failing. */
export default function useWatchlistRemoval(
  watchlistItems: WatchlistItemDto[],
) {
  const t = useTranslations("watchlist");
  const changes = watchlistService.useWatchlistChanges();
  const [isRemoving, setIsRemoving] = useState(false);

  async function handleRemove() {
    setIsRemoving(true);

    try {
      for (const watchlistItem of watchlistItems) {
        await changes.removeWatch(watchlistItem.id);
      }
      toast.success(t("removal.success"));
    } catch {
      toast.error(t("removal.error"));
    } finally {
      setIsRemoving(false);
    }
  }

  return { isRemoving, handleRemove };
}
