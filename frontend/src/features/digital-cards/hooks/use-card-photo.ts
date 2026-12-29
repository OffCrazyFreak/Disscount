import { useEffect, useState } from "react";

import type { CardPhotoSize } from "@/constants/card-codes";
import { fetchCardPhotoBlob } from "@/lib/api/digital-cards/photo-queries";
import type { CardPhotoDto } from "@/lib/api/types";
import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import {
  photoKey,
  readPhoto,
  writePhoto,
} from "@/lib/offline/card-photos/card-photo-store";
import { currentPurgeGeneration } from "@/lib/offline/cache/purge-gate";

// Many tiles can ask for the same blob in one render pass; they share one request.
const inflight = new Map<string, Promise<Blob>>();

async function loadPhoto(
  cardId: string,
  photo: CardPhotoDto,
  size: CardPhotoSize,
): Promise<Blob> {
  const generation = currentPurgeGeneration();
  const key = photoKey(
    getCacheIdentity(),
    cardId,
    photo.slot,
    size,
    photo.sha256,
  );

  const cached = await readPhoto(key);
  if (cached) return cached;

  let pending = inflight.get(key);
  if (!pending) {
    pending = fetchCardPhotoBlob(cardId, photo.slot, size, photo.sha256)
      .then(async (blob) => {
        await writePhoto(key, blob, generation).catch(() => undefined);
        return blob;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, pending);
  }
  return pending;
}

interface ICardPhoto {
  url: string | undefined;
  hasFailed: boolean;
  retry: () => void;
}

interface IPhotoUrl {
  key: string;
  url: string;
}

export function useCardPhoto(
  cardId: string,
  photo: CardPhotoDto | undefined,
  size: CardPhotoSize,
): ICardPhoto {
  const [loaded, setLoaded] = useState<IPhotoUrl>();
  const [failedKey, setFailedKey] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const slot = photo?.slot;
  const sha256 = photo?.sha256;
  const key =
    slot && sha256 ? `${cardId}:${slot}:${size}:${sha256}` : undefined;

  useEffect(() => {
    if (!slot || !sha256 || !key) return;

    let cancelled = false;
    let objectUrl: string | undefined;

    loadPhoto(cardId, { slot, sha256 }, size)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setLoaded({ key, url: objectUrl });
      })
      .catch(() => {
        if (!cancelled) setFailedKey(key);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [cardId, slot, sha256, size, key, attempt]);

  // After the key changes the stored URL has been revoked; it must not be handed out.
  const url = loaded && loaded.key === key ? loaded.url : undefined;

  function retry() {
    setFailedKey(undefined);
    setAttempt((count) => count + 1);
  }

  return {
    url,
    hasFailed: !url && key !== undefined && failedKey === key,
    retry,
  };
}
