import { useEffect, useState } from "react";

import usePageVisible from "@/hooks/runtime/use-page-visible";
import { useMarkSeen } from "@/lib/api/notifications/hooks";
import { useNewPriceDrops } from "@/lib/notifications/use-new-price-drops";

/** Call it where the offers are on screen; a background tab does not count. Returns the rows it marked. */
export function useMarkPriceDropsSeen(): string[] {
  const isVisible = usePageVisible();
  const { newIds, isSettled } = useNewPriceDrops();
  const { mutate: markSeen } = useMarkSeen();
  // Once per visit, or a failing server would be asked again on every refetch.
  const [marked, setMarked] = useState<string[]>([]);

  const newKey = newIds.join(",");

  useEffect(() => {
    // A saved copy can hold yesterday's row under the id of today's new price, so the fresh answer comes first.
    if (!isVisible || !isSettled || !newKey) return;

    const unmarked = newKey.split(",").filter((id) => !marked.includes(id));
    if (unmarked.length === 0) return;

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMarked([...marked, ...unmarked]);
    markSeen(unmarked);
  }, [isVisible, isSettled, newKey, marked, markSeen]);

  return marked;
}
