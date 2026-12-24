import { Bell } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { WATCHLIST_HREF } from "@/utils/links/watchlist-links";

interface IBellEmptyStateProps {
  titleId: string;
  watchedCount: number;
  onSelect: () => void;
}

export default function BellEmptyState({
  titleId,
  watchedCount,
  onSelect,
}: IBellEmptyStateProps) {
  const t = useTranslations("common.notifications");
  const isWatching = watchedCount > 0;

  return (
    <div className="space-y-2 px-6 py-8 text-center">
      <Bell
        className="mx-auto size-9 text-muted-foreground"
        aria-hidden="true"
      />

      <h2 id={titleId}>
        {isWatching ? t("emptyWatching") : t("emptyNotWatching")}
      </h2>

      <p className="text-sm text-pretty text-muted-foreground">
        {isWatching
          ? t("emptyWatchingHint", { count: watchedCount })
          : t("emptyNotWatchingHint")}
      </p>

      <Button asChild variant="outline" className="mt-2">
        <Link
          href={isWatching ? WATCHLIST_HREF : "/products"}
          onClick={onSelect}
        >
          {isWatching ? t("openWatchlist") : t("findProduct")}
        </Link>
      </Button>
    </div>
  );
}
