import type { QueryClient } from "@tanstack/react-query";

import type { DigitalCardRequest } from "@/lib/api/types";
import { queueChange } from "@/lib/offline/queue/queue-change";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";

interface ICardSave {
  cardId: string;
  data: DigitalCardRequest;
  isNew: boolean;
  submitId?: string;
}

/** Card changes go through the same queue as lists, online too, so cards and lists behave alike. */
export function cardChanges(queryClient: QueryClient) {
  return {
    saveCard({
      cardId,
      data,
      isNew,
      submitId,
    }: ICardSave): Promise<IQueuedChange> {
      return queueChange(queryClient, {
        kind: "cardPut",
        cardId,
        data,
        isNew,
        submitId,
      });
    },

    async deleteCard(cardId: string) {
      await queueChange(queryClient, { kind: "cardDelete", cardId });
    },

    async pinCard(cardId: string, pinned: boolean) {
      await queueChange(queryClient, { kind: "cardPin", cardId, pinned });
    },

    async archiveCard(cardId: string, archived: boolean) {
      await queueChange(queryClient, { kind: "cardArchive", cardId, archived });
    },
  };
}
