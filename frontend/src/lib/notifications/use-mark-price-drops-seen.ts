import { useEffect, useState } from "react";

import usePageVisible from "@/hooks/runtime/use-page-visible";
import { useMarkSeen } from "@/lib/api/notifications/hooks";
import type { PriceDropDto, ShownNews } from "@/lib/api/types";
import { useNewPriceDrops } from "@/lib/notifications/use-new-price-drops";

/** Marks the offers on screen as seen; a background tab does not count. Answers which ones were new on this visit. */
export function useMarkPriceDropsSeen(onScreen: PriceDropDto[]) {
  const isVisible = usePageVisible();
  const { isSettled } = useNewPriceDrops();
  const { mutate: markSeen } = useMarkSeen();
  // Once per visit, or a failing server would be asked again on every refetch.
  const [marked, setMarked] = useState<ShownNews[]>([]);

  function wasMarked(drop: PriceDropDto) {
    return marked.some(
      ({ id, newsAt }) => id === drop.id && newsAt === drop.newsAt,
    );
  }

  const unmarked = new Map<string, ShownNews>();
  for (const drop of onScreen) {
    const { id, isNew, newsAt } = drop;
    if (isNew && newsAt && !wasMarked(drop)) unmarked.set(id, { id, newsAt });
  }
  // By value, because the offers are a new array on every render.
  const unmarkedNews = JSON.stringify([...unmarked.values()]);

  useEffect(() => {
    // Offline or before the fresh answer the server cannot be told, and the number would only come back.
    if (!isVisible || !isSettled) return;

    const news = JSON.parse(unmarkedNews) as ShownNews[];
    if (news.length === 0) return;

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMarked((before) => [...before, ...news]);
    markSeen(news);
  }, [isVisible, isSettled, unmarkedNews, markSeen]);

  return wasMarked;
}
