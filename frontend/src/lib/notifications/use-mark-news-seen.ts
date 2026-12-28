import { useEffect, useState } from "react";

import usePageVisible from "@/hooks/runtime/use-page-visible";
import { useMarkSeen } from "@/lib/api/notifications/hooks";
import type { ShownNews } from "@/lib/api/types";
import { useNewPriceDrops } from "@/lib/notifications/use-new-price-drops";

interface INews {
  id: string;
  isNew: boolean;
  newsAt: string | null;
}

/** Marks what is on screen as seen, not in a background tab. Answers which ones were new on this visit. */
export function useMarkNewsSeen(onScreen: INews[]) {
  const isVisible = usePageVisible();
  const { isSettled } = useNewPriceDrops();
  const { mutate: markSeen } = useMarkSeen();
  // Once per visit, or a failing server would be asked again on every refetch.
  const [marked, setMarked] = useState<ShownNews[]>([]);

  function wasMarked(shown: INews) {
    return marked.some(
      ({ id, newsAt }) => id === shown.id && newsAt === shown.newsAt,
    );
  }

  const unmarked = new Map<string, ShownNews>();
  for (const shown of onScreen) {
    const { id, isNew, newsAt } = shown;
    if (isNew && newsAt && !wasMarked(shown)) unmarked.set(id, { id, newsAt });
  }
  // By value, because they are a new array on every render.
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
