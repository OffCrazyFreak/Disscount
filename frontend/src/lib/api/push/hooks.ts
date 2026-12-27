import { useQuery } from "@tanstack/react-query";

import { PUSH_QUERY_KEYS } from "@/lib/api/push/keys";
import { getPush } from "@/lib/api/push/queries";
import { withQueuedPush } from "@/lib/offline/queue/cache/queue-cache";
import { queueReady } from "@/lib/offline/queue/queue-state";

export function usePushQuery({ enabled = true } = {}) {
  return useQuery({
    queryKey: PUSH_QUERY_KEYS.me,
    queryFn: async () => {
      await queueReady();
      return withQueuedPush(await getPush());
    },
    enabled,
  });
}
