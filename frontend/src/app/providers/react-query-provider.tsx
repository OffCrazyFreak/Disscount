"use client";

import { onlineManager, QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import dynamic from "next/dynamic";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import {
  deleteOrphanedSnapshots,
  persistOptions,
  saveCacheNow,
} from "@/lib/offline/cache/persister";
import {
  dismissRefusedChanges,
  showRefusedChanges,
} from "@/components/custom/offline/show-refused-changes";
import { createQueryClientConfig } from "@/lib/api/query-client-defaults";
import { DIGITAL_CARD_QUERY_KEYS } from "@/lib/api/digital-cards/keys";
import { bindLastUsedQueryClient } from "@/lib/api/digital-cards/last-used";
import {
  replayCardPhotoOutbox,
  type PhotoToastTranslator,
} from "@/lib/offline/card-photos/card-photo-outbox";
import {
  bindListQueue,
  sendQueuedChanges,
  setAfterCardSaved,
} from "@/lib/offline/queue/sending/queue-sender";
import { setOnRefused } from "@/lib/offline/queue/sending/drop-refused";
import { refreshQueuedChanges } from "@/lib/offline/queue/queue-state";
import { layerQueueOnCache } from "@/lib/offline/queue/cache/queue-cache";
import {
  hasOldCardWrites,
  migrateCardMutations,
} from "@/lib/offline/queue/migrate-card-mutations";
import { seedGuestLists } from "@/lib/offline/guest-lists/seed-guest-lists";
import { clientEnv } from "@/lib/env";
import {
  ANONYMOUS_IDENTITY,
  getCacheIdentity,
  subscribeToCacheIdentity,
} from "@/lib/offline/cache/cache-identity";

const ReactQueryDevtools = dynamic(
  () =>
    import("@tanstack/react-query-devtools").then(
      (module) => module.ReactQueryDevtools,
    ),
  { ssr: false },
);

async function moveOldCardWrites(queryClient: QueryClient) {
  if (!hasOldCardWrites(queryClient)) return;

  try {
    await migrateCardMutations(queryClient);
  } finally {
    // At once, or a reload would find a moved change on disk again and send an old edit twice.
    await saveCacheNow(queryClient);
  }
}

// Photos go after the queued card saves, or an upload for a card the server has not seen answers 404 and is dropped.
function replayQueuedWrites(
  queryClient: QueryClient,
  tCards: PhotoToastTranslator,
) {
  // A move of older card writes that failed at start is tried again before each send.
  void moveOldCardWrites(queryClient)
    .catch(() => undefined)
    .then(sendQueuedChanges)
    .then(() => replayCardPhotoOutbox(queryClient, tCards))
    .catch(() => undefined);
}

interface IReactQueryProviderWrapperProps {
  children: ReactNode;
}

export default function ReactQueryProviderWrapper({
  children,
}: IReactQueryProviderWrapperProps) {
  const t = useTranslations("ui");
  const tRefused = useTranslations("common.offline.refusedChange");
  const tCards = useTranslations("digitalCards");

  const [queryClient] = useState(() => {
    // onlineManager starts online, so restored writes would be sent and dropped; a false onLine is reliable.
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      onlineManager.setOnline(false);
    }

    const client = new QueryClient(createQueryClientConfig());
    // Cards and the snapshot stay however long the app runs without visiting the wallet, restored ones too.
    client.setQueryDefaults(DIGITAL_CARD_QUERY_KEYS.all, { gcTime: Infinity });

    bindListQueue(client);

    return client;
  });

  useEffect(() => {
    // Bound again on a language switch, which keeps this provider mounted.
    setOnRefused((refused) =>
      showRefusedChanges(queryClient, refused, tRefused),
    );
    return () => setOnRefused(undefined);
  }, [queryClient, tRefused]);

  useEffect(() => {
    // Blocked storage just leaves the old keys where they are.
    deleteOrphanedSnapshots().catch(() => undefined);
  }, []);

  useEffect(() => {
    bindLastUsedQueryClient(queryClient);

    function replayWrites() {
      replayQueuedWrites(queryClient, tCards);
    }

    // iOS has no background sync, so a return to the app is the next chance to send.
    function sendOnReturn() {
      if (document.visibilityState !== "visible") return;
      void refreshQueuedChanges().then(replayWrites);
    }

    // A session that ended kept its changes; signing back in as that account sends them.
    function sendAfterSignIn() {
      if (getCacheIdentity() === ANONYMOUS_IDENTITY) return;
      void refreshQueuedChanges().then(replayWrites);
    }

    setAfterCardSaved(() => {
      void replayCardPhotoOutbox(queryClient, tCards).catch(() => undefined);
    });

    window.addEventListener("online", replayWrites);
    document.addEventListener("visibilitychange", sendOnReturn);
    const stopIdentity = subscribeToCacheIdentity(() => {
      dismissRefusedChanges();
      sendAfterSignIn();
    });
    return () => {
      window.removeEventListener("online", replayWrites);
      document.removeEventListener("visibilitychange", sendOnReturn);
      stopIdentity();
      setAfterCardSaved(undefined);
    };
  }, [queryClient, tCards]);

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={persistOptions}
      onSuccess={() => {
        // Awaited by the provider, so the offline list page never says "not saved" before the guest copy lands.
        const seeded = seedGuestLists(queryClient);
        // Layered after the guest copies too, which carry no queued change of their own.
        void Promise.all([
          seeded,
          moveOldCardWrites(queryClient).catch(() => undefined),
        ])
          .then(() => layerQueueOnCache(queryClient))
          .then(() => replayQueuedWrites(queryClient, tCards));
        return seeded;
      }}
      onError={() => {
        // A half-applied restore could show some saved data and not the rest, so start from nothing.
        queryClient.clear();
        toast.error(t("offline.restoreFailed"));
      }}
    >
      {children}

      {/* Its button sits over the mobile bottom nav, so it is opt-in. */}
      {clientEnv.NEXT_PUBLIC_ENABLE_REACT_QUERY_DEVTOOLS && (
        <ReactQueryDevtools />
      )}
    </PersistQueryClientProvider>
  );
}
