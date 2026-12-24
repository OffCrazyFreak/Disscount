import { queryOptions, useQuery } from "@tanstack/react-query";

import { DIGITAL_CARD_QUERY_KEYS } from "@/lib/api/digital-cards/keys";
import {
  getDigitalCardsConfig,
  getMyDigitalCards,
} from "@/lib/api/digital-cards/queries";
import type { DigitalCardDto } from "@/lib/api/types";
import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { withQueuedCards } from "@/lib/offline/queue/cache/queue-cache";
import { queueReady } from "@/lib/offline/queue/queue-state";
import { pruneToCards } from "@/lib/offline/card-photos/card-photo-store";

async function fetchCardsAndPrunePhotos(): Promise<DigitalCardDto[]> {
  const identity = getCacheIdentity();
  await queueReady();
  const cards = withQueuedCards(await getMyDigitalCards());

  // Drops photos of deleted cards, but not after an account switch, where these cards would prune the next account's.
  if (getCacheIdentity() === identity) {
    void pruneToCards(identity, cards).catch(() => undefined);
  }

  return cards;
}

export function myDigitalCardsQueryOptions() {
  return queryOptions({
    queryKey: DIGITAL_CARD_QUERY_KEYS.me,
    queryFn: fetchCardsAndPrunePhotos,
  });
}

function digitalCardsConfigQueryOptions() {
  return queryOptions({
    queryKey: DIGITAL_CARD_QUERY_KEYS.config,
    queryFn: getDigitalCardsConfig,
    staleTime: 5 * 60_000,
  });
}

export function useGetMyDigitalCards({
  enabled = true,
}: { enabled?: boolean } = {}) {
  return useQuery({ ...myDigitalCardsQueryOptions(), enabled });
}

export function useDigitalCardsConfig({
  enabled = true,
}: { enabled?: boolean } = {}) {
  return useQuery({ ...digitalCardsConfigQueryOptions(), enabled });
}
