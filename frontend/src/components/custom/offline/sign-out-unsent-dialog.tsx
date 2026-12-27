"use client";

import { useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CloudUpload, LogOut } from "lucide-react";
import { useTranslations } from "next-intl";

import { ModalShell } from "@/components/custom/modal/modal-shell";
import ConfirmDialogHero from "@/components/custom/modal/confirm-dialog-hero";
import { Button } from "@/components/ui/button";
import { useOnlineStatus } from "@/hooks/runtime/use-online-status";
import { replayCardPhotoOutbox } from "@/lib/offline/card-photos/card-photo-outbox";
import { countRefusalsTold } from "@/lib/offline/queue/sending/refusal-count";
import { sendQueuedChanges } from "@/lib/offline/queue/sending/queue-sender";
import {
  dismissSignOutQuestion,
  getServerSyncUi,
  getSyncUi,
  subscribeSyncUi,
} from "@/lib/offline/sync/sync-ui-store";
import { countUnsentChanges } from "@/lib/offline/sync/unsent-changes";

/** Asks before a sign-out would delete changes this device has not sent yet. */
export default function SignOutUnsentDialog() {
  const t = useTranslations("common.offline.signOutUnsent");
  const tCards = useTranslations("digitalCards");
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();
  const { pendingSignOut, unsentAtAsk } = useSyncExternalStore(
    subscribeSyncUi,
    getSyncUi,
    getServerSyncUi,
  );
  const [busy, setBusy] = useState<"sync" | "discard" | null>(null);
  const [isStillUnsent, setIsStillUnsent] = useState(false);

  // Wrapped, because useState would call a stored function as an updater.
  const [openedFor, setOpenedFor] = useState(() => pendingSignOut);
  if (pendingSignOut !== openedFor) {
    setOpenedFor(() => pendingSignOut);
    if (pendingSignOut) setIsStillUnsent(false);
  }

  async function signOut() {
    const run = pendingSignOut;
    dismissSignOutQuestion();
    await run?.();
  }

  async function syncThenSignOut() {
    const asked = pendingSignOut;
    setBusy("sync");
    const refusedBefore = countRefusalsTold();
    try {
      // Photos after their card saves, or an upload for a card the server has not seen is dropped.
      await sendQueuedChanges()
        .then(() => replayCardPhotoOutbox(queryClient, tCards))
        // The recount below decides; a photo store that fails must not leave the dialog stuck.
        .catch(() => undefined);
      if ((await countUnsentChanges()) > 0) {
        setIsStillUnsent(true);
        return;
      }
      // Another account signing in meanwhile closed this question; signing out now would sign that one out.
      if (getSyncUi().pendingSignOut !== asked) return;
      // The message just shown says what was not saved; signing out now would take it away unread.
      if (countRefusalsTold() !== refusedBefore) {
        dismissSignOutQuestion();
        return;
      }
      await signOut();
    } finally {
      setBusy(null);
    }
  }

  async function discardAndSignOut() {
    setBusy("discard");
    try {
      await signOut();
    } finally {
      setBusy(null);
    }
  }

  return (
    <ModalShell
      open={pendingSignOut !== null}
      onOpenChange={(open) => !open && dismissSignOutQuestion()}
      size="sm"
      centered
      preventClose={busy !== null}
      title={t("title", { count: unsentAtAsk })}
      description={t("description")}
      hero={<ConfirmDialogHero icon={LogOut} isDestructive={false} />}
      footer={
        <div className="flex flex-col gap-2 px-6 pb-6 pt-3">
          {isStillUnsent && (
            <p role="alert" className="text-sm text-destructive">
              {t("stillUnsent")}
            </p>
          )}
          {!isOnline && (
            <p className="text-sm text-muted-foreground">{t("offlineHint")}</p>
          )}

          <Button
            icon={CloudUpload}
            iconPlacement="left"
            loading={busy === "sync"}
            loadingIconPlacement="left"
            disabled={!isOnline || busy !== null}
            onClick={syncThenSignOut}
          >
            {t("syncFirst")}
          </Button>
          <Button
            variant="destructive"
            icon={LogOut}
            iconPlacement="left"
            loading={busy === "discard"}
            loadingIconPlacement="left"
            disabled={busy !== null}
            onClick={discardAndSignOut}
          >
            {t("discard")}
          </Button>
          <Button
            variant="ghost"
            disabled={busy !== null}
            onClick={dismissSignOutQuestion}
          >
            {t("cancel")}
          </Button>
        </div>
      }
    />
  );
}
