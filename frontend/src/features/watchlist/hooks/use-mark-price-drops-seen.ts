import { useEffect, useRef } from "react";

import usePageVisible from "@/hooks/runtime/use-page-visible";
import { useMarkSeen } from "@/lib/api/notifications/hooks";
import { useNewPriceDrops } from "@/lib/notifications/use-new-price-drops";

/** Being on the watchlist page is looking, but a background tab left on it is not. */
export function useMarkPriceDropsSeen() {
  const isVisible = usePageVisible();
  const { newIds } = useNewPriceDrops();
  const { mutate: markSeen } = useMarkSeen();
  // Once per visit, or a failing server would be asked again on every refetch.
  const sent = useRef(new Set<string>());
  const newKey = newIds.join(",");

  useEffect(() => {
    if (!isVisible || !newKey) return;

    const unsent = newKey.split(",").filter((id) => !sent.current.has(id));
    if (unsent.length === 0) return;

    unsent.forEach((id) => sent.current.add(id));
    markSeen(unsent);
  }, [isVisible, newKey, markSeen]);
}
