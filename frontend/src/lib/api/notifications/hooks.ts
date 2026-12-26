import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { NOTIFICATION_QUERY_KEYS } from "@/lib/api/notifications/keys";
import { getBell, markSeen } from "@/lib/api/notifications/queries";
import type { BellDto, ShownNews } from "@/lib/api/types";
import { editCachedData } from "@/lib/offline/queue/cache/edit-cached-data";
import { withQueuedCardsInBell } from "@/lib/offline/queue/cache/queue-cache";
import { queueReady } from "@/lib/offline/queue/queue-state";

export function useBellQuery({ enabled = true } = {}) {
  return useQuery({
    queryKey: NOTIFICATION_QUERY_KEYS.bell,
    queryFn: async () => {
      const bell = await getBell();
      await queueReady();

      return withQueuedCardsInBell(bell);
    },
    enabled,
  });
}

/** The number clears at once on this device; when the server never hears of it, its next answer brings it back. */
export function useMarkSeen() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (news: ShownNews[]) => markSeen({ news }),
    onMutate: async (news) => {
      // An answer still on its way was read before this and would make the rows new again.
      await queryClient.cancelQueries({
        queryKey: NOTIFICATION_QUERY_KEYS.bell,
      });

      function withoutShown<
        T extends { id: string; isNew: boolean; newsAt: string | null },
      >(rows: T[]): T[] {
        return rows.map((row) =>
          news.some(({ id, newsAt }) => id === row.id && newsAt === row.newsAt)
            ? { ...row, isNew: false }
            : row,
        );
      }

      editCachedData<BellDto>(
        queryClient,
        NOTIFICATION_QUERY_KEYS.bell,
        (bell) =>
          bell && {
            ...bell,
            priceDrops: withoutShown(bell.priceDrops),
            expiringCards: withoutShown(bell.expiringCards),
          },
      );
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: NOTIFICATION_QUERY_KEYS.bell }),
  });
}
