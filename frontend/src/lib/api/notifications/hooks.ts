import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { NOTIFICATION_QUERY_KEYS } from "@/lib/api/notifications/keys";
import { getBell, markSeen } from "@/lib/api/notifications/queries";
import type { BellDto } from "@/lib/api/types";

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
    mutationFn: (ids: string[]) => markSeen({ ids }),
    onMutate: async (ids) => {
      // An answer still on its way was read before this and would make the rows new again.
      await queryClient.cancelQueries({
        queryKey: NOTIFICATION_QUERY_KEYS.bell,
      });

      queryClient.setQueryData<BellDto>(
        NOTIFICATION_QUERY_KEYS.bell,
        (bell) =>
          bell && {
            ...bell,
            priceDrops: bell.priceDrops.map((drop) =>
              ids.includes(drop.id) ? { ...drop, isNew: false } : drop,
            ),
          },
        // The prices are as old as before, and the page says when they were last updated.
        {
          updatedAt: queryClient.getQueryState(NOTIFICATION_QUERY_KEYS.bell)
            ?.dataUpdatedAt,
        },
      );
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: NOTIFICATION_QUERY_KEYS.bell }),
  });
}
