import { useQuery } from "@tanstack/react-query";

import { PUSH_QUERY_KEYS } from "@/lib/api/push/keys";
import { getPush } from "@/lib/api/push/queries";

export function usePushQuery({ enabled = true } = {}) {
  return useQuery({ queryKey: PUSH_QUERY_KEYS.me, queryFn: getPush, enabled });
}
