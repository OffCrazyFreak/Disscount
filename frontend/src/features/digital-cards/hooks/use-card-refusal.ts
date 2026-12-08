"use client";

import { useRefusedPhotos } from "@/lib/offline/card-photos/use-refused-photos";
import {
  useHasRefusedChange,
  useHasRefusedDelete,
} from "@/lib/offline/queue/use-queued-changes";

/** Whether the card tile shows the red chip, and fades for a delete the server refused. */
export function useCardRefusal(cardId: string) {
  const hasRefusedChange = useHasRefusedChange(cardId);
  const hasRefusedPhoto = useRefusedPhotos().some(
    (photo) => photo.cardId === cardId,
  );
  const isRefusedDelete = useHasRefusedDelete(cardId);

  return { isRefused: hasRefusedChange || hasRefusedPhoto, isRefusedDelete };
}
