import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { NOTIFICATION_QUERY_KEYS } from "@/lib/api/notifications/keys";
import { getBell, markSeen } from "@/lib/api/notifications/queries";
import type { BellDto, PriceDropDto, ShownNews } from "@/lib/api/types";
import { editCachedData } from "@/lib/offline/queue/edit-cached-data";

export function useBellQuery({ enabled = true } = {}) {
  return useQuery({
    queryKey: NOTIFICATION_QUERY_KEYS.bell,
    queryFn: getBell,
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

      function wasShown(drop: PriceDropDto) {
        return news.some(
          ({ id, newsAt }) => id === drop.id && newsAt === drop.newsAt,
        );
      }

      editCachedData<BellDto>(
        queryClient,
        NOTIFICATION_QUERY_KEYS.bell,
        (bell) =>
          bell && {
            ...bell,
            priceDrops: bell.priceDrops.map((drop) =>
              wasShown(drop) ? { ...drop, isNew: false } : drop,
            ),
          },
      );
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: NOTIFICATION_QUERY_KEYS.bell }),
  });
}
