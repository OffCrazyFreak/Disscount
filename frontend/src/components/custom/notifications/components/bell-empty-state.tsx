import { Bell } from "lucide-react";
import { useTranslations } from "next-intl";

import BellNotice from "@/components/custom/notifications/components/bell-notice";
import { Button } from "@/components/ui/button";
import { useFailedAccountData } from "@/hooks/runtime/use-failed-account-data";
import { useUser } from "@/context/user-context";
import { Link } from "@/i18n/navigation";
import { watchlistService } from "@/lib/api";
import { groupWatchlistItemsByProduct } from "@/lib/watchlist/watchlist-grouping-utils";
import { WATCHLIST_HREF } from "@/utils/links/watchlist-links";

interface IBellEmptyStateProps {
  titleId: string;
  onSelect: () => void;
}

export default function BellEmptyState({
  titleId,
  onSelect,
}: IBellEmptyStateProps) {
  const t = useTranslations("common.notifications");
  const { isAuthenticated } = useUser();
  const watchlist = watchlistService.useGetCurrentUserWatchlist({
    enabled: isAuthenticated,
  });

  const { retry } = useFailedAccountData(watchlist);

  if (watchlist.isLoading) return <BellNotice titleId={titleId} />;

  // Unknown is not zero: without an answer nobody is told that they watch nothing.
  if (!watchlist.data) return <BellNotice titleId={titleId} onRetry={retry} />;

  const watchedCount = groupWatchlistItemsByProduct(watchlist.data).length;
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
