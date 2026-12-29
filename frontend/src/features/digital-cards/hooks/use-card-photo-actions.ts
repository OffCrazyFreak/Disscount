import { toastLostPhoto } from "@/lib/offline/card-photos/toast-lost-photo";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { CARD_PHOTO_SLOTS, type CardPhotoSlot } from "@/constants/card-codes";
import { setCardPhotoInCache } from "@/lib/api/digital-cards/photo-cache";
import { problemMessage } from "@/lib/api/problem-details";
import { currentPurgeGeneration } from "@/lib/offline/cache/purge-gate";
import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import {
  discardQueuedCardPhoto,
  enqueueCardPhoto,
  enqueueCardPhotoRemoval,
  hasQueuedCardPhoto,
  type IQueuedEntry,
  sendQueuedCardPhoto,
} from "@/lib/offline/card-photos/card-photo-outbox";
import { deleteSlotForCard } from "@/lib/offline/card-photos/card-photo-store";
import { httpStatus } from "@/lib/offline/writes/failure-policy";
import { isNetworkFailure } from "@/lib/offline/writes/is-network-failure";
import {
  prepareCardImage,
  type IPreparedCardImage,
} from "@/features/digital-cards/utils/card-image";
import { ImageProcessingError } from "@/utils/browser/image";

export interface IQueuedCardPhoto extends IQueuedEntry {
  slot: CardPhotoSlot;
  op: "put" | "delete";
}

type PhotoStatus = "uploading" | "queued" | "error";
type StatusMap = Partial<Record<CardPhotoSlot, PhotoStatus>>;

export function useCardPhotoActions(cardId: string) {
  const t = useTranslations("digitalCards.photos.errors");
  const tImage = useTranslations("digitalCards.errors.image");
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<StatusMap>({});

  useEffect(() => {
    let cancelled = false;

    void Promise.all(
      CARD_PHOTO_SLOTS.map(async (slot) =>
        (await hasQueuedCardPhoto(cardId, slot)) ? slot : null,
      ),
    ).then((queued) => {
      if (cancelled) return;
      setStatus((old) => {
        const next = { ...old };
        for (const slot of queued) if (slot) next[slot] ??= "queued";
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [cardId]);

  function mark(slot: CardPhotoSlot, value: PhotoStatus | undefined) {
    setStatus((old) => ({ ...old, [slot]: value }));
  }

  async function queueUpload(
    slot: CardPhotoSlot,
    file: File,
    submitId?: string,
  ): Promise<IQueuedCardPhoto | undefined> {
    mark(slot, "uploading");

    const identity = getCacheIdentity();
    const generation = currentPurgeGeneration();
    let prepared: IPreparedCardImage;
    try {
      prepared = await prepareCardImage(file, slot);
    } catch (error) {
      mark(slot, "error");
      toast.error(
        error instanceof ImageProcessingError
          ? tImage(error.code)
          : t("processFailed"),
      );
      return undefined;
    }

    if (
      getCacheIdentity() !== identity ||
      currentPurgeGeneration() !== generation
    )
      return undefined;

    let queued: IQueuedEntry | undefined;
    try {
      queued = await enqueueCardPhoto(
        cardId,
        slot,
        prepared.full,
        prepared.thumb,
        submitId,
      );
    } catch {
      mark(slot, "error");
      toast.error(t("saveFailed"));
      return undefined;
    }

    mark(slot, "queued");
    return queued && { ...queued, slot, op: "put" };
  }

  async function queueRemoval(
    slot: CardPhotoSlot,
    submitId?: string,
  ): Promise<IQueuedCardPhoto | undefined> {
    try {
      // Replaces a waiting upload for the slot, since the removal is the newer choice.
      const queued = await enqueueCardPhotoRemoval(cardId, slot, submitId);
      return queued && { ...queued, slot, op: "delete" };
    } catch {
      toast.error(t("removeFailed"));
      return undefined;
    }
  }

  async function sendUpload({ slot, nonce }: IQueuedCardPhoto): Promise<void> {
    if (!navigator.onLine) return;

    // A 404 means the card's own save has not reached the server yet; the outbox replays after paused saves resume.
    const {
      outcome,
      nonce: handled,
      error,
    } = await sendQueuedCardPhoto(queryClient, cardId, slot, true);

    // A newer choice was sent in this one's place; its own caller reports the result.
    if (handled !== undefined && handled !== nonce) return;

    if (outcome === "sent") {
      mark(slot, undefined);
      return;
    }

    mark(slot, outcome === "kept" ? "queued" : "error");
    // The form already closed on "saved", so a refusal is announced; a lost connection waits quietly.
    const waitsQuietly =
      error === undefined ||
      isNetworkFailure(error) ||
      httpStatus(error) === 404;
    if (outcome === "dropped") {
      toastLostPhoto(problemMessage(error, t("saveFailed")));
    } else if (!waitsQuietly) {
      toast.error(problemMessage(error, t("saveFailed")));
    }
  }

  async function sendRemoval({ slot, nonce }: IQueuedCardPhoto): Promise<void> {
    let isLost = false;
    try {
      if (navigator.onLine) {
        const result = await sendQueuedCardPhoto(queryClient, cardId, slot);

        // A newer choice queued while this waited was sent instead and owns the slot.
        if (result.nonce !== undefined && result.nonce !== nonce) return;
        isLost = result.outcome === "dropped";
        if (isLost) throw result.error;
      }
    } catch {
      if (isLost) toastLostPhoto(t("removeFailed"));
      else toast.error(t("removeFailed"));
      return;
    }

    setCardPhotoInCache(queryClient, cardId, slot, null);
    mark(slot, undefined);
    void deleteSlotForCard(getCacheIdentity(), cardId, slot).catch(
      () => undefined,
    );
  }

  /** Offline it only shows the change; the outbox sends it after the card's paused save. */
  function send(queued: IQueuedCardPhoto): Promise<void> {
    return queued.op === "put" ? sendUpload(queued) : sendRemoval(queued);
  }

  async function discard(queued: IQueuedCardPhoto): Promise<void> {
    // A photo still waiting from an earlier save comes back with its entry, so the slot stays queued.
    mark(queued.slot, queued.replaced?.op === "put" ? "queued" : undefined);
    await discardQueuedCardPhoto(cardId, queued.slot, queued).catch(
      () => undefined,
    );
  }

  return { queueUpload, queueRemoval, send, discard, status };
}
