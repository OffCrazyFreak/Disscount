"use client";

import { useEffect } from "react";
import { useIsRestoring, useQueryClient } from "@tanstack/react-query";

import { useUser } from "@/context/user-context";
import { useOnlineStatus } from "@/hooks/runtime/use-online-status";
import { prefetchOwnData } from "@/lib/offline/prefetch/prefetch-own-data";
import { prefetchStoreData } from "@/lib/offline/prefetch/prefetch-store-data";

// After restore, so a saved copy counts; a page opened offline saves the data once the connection is back.
export default function PrefetchOfflineData() {
  const queryClient = useQueryClient();
  const isRestoring = useIsRestoring();
  const isOnline = useOnlineStatus();
  const accountId = useUser().user?.id;

  // Not idle: a few KB that a shopper may need at the till within seconds of opening the app.
  useEffect(() => {
    if (isRestoring || !isOnline || !accountId) return;

    void prefetchOwnData(queryClient);
  }, [accountId, isOnline, isRestoring, queryClient]);

  // Idle, so the larger store data never competes with what is on screen.
  useEffect(() => {
    if (isRestoring || !isOnline) return;

    const run = () => void prefetchStoreData(queryClient);

    if (typeof requestIdleCallback === "function") {
      const id = requestIdleCallback(run, { timeout: 10_000 });
      return () => cancelIdleCallback(id);
    }

    const id = setTimeout(run, 3_000);
    return () => clearTimeout(id);
  }, [isOnline, isRestoring, queryClient]);

  return null;
}
