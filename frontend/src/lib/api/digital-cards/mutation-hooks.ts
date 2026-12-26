import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { cardChanges } from "@/lib/offline/queue/card-changes";

/** Card saves, deletes, pins and archives go through the offline queue, like list changes. */
export function useCardChanges() {
  const queryClient = useQueryClient();
  return useMemo(() => cardChanges(queryClient), [queryClient]);
}
