"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import CardAnnouncer from "@/features/digital-cards/components/card-announcer";
import DigitalCardsResults from "@/features/digital-cards/components/digital-cards-results";
import DigitalCardsToolbar from "@/features/digital-cards/components/digital-cards-toolbar";
import { useAutoOpenSingleCard } from "@/features/digital-cards/hooks/use-auto-open-single-card";
import { useDigitalCardsSort } from "@/features/digital-cards/hooks/use-digital-cards-sort";
import { useWalletCards } from "@/features/digital-cards/hooks/use-wallet-cards";
import {
  filterCards,
  sortCards,
} from "@/features/digital-cards/utils/display/card-sorting";
import LoadFailed from "@/components/custom/common/feedback/load-failed";
import NotSavedOffline from "@/components/custom/common/feedback/not-saved-offline";
import SearchResultsStatus from "@/components/custom/live-status/search-results-status";
import SearchBar from "@/components/custom/search/search-bar";
import SearchBarSkeleton from "@/components/custom/search/search-bar-skeleton";
import { usePathname } from "@/i18n/navigation";

export default function DigitalCardsContent() {
  const t = useTranslations("digitalCards");
  // Read on the client and searched shallowly, because offline a server render per keystroke would lose what was typed.
  const query = useSearchParams().get("q") ?? "";
  const pathname = usePathname();
  const [sortMode, setSortMode] = useDigitalCardsSort();

  const { cards, canAutoOpen, isNotSavedOffline, isLoading, hasFailed, retry } =
    useWalletCards();
  const hasNoCount = isLoading || hasFailed;

  const matching = sortCards(filterCards(cards, query), sortMode);

  const activeCards = cards.filter((card) => !card.archivedAt);
  useAutoOpenSingleCard({
    ready: canAutoOpen,
    singleCardId: activeCards.length === 1 ? activeCards[0].id : null,
  });

  if (isNotSavedOffline)
    return <NotSavedOffline title={t("list.loginTitle")} />;

  return (
    <div className="space-y-4">
      <Suspense fallback={<SearchBarSkeleton submitButtonLocation="none" />}>
        <SearchBar
          placeholder={t("list.searchPlaceholder")}
          searchRoute={pathname}
          submitButtonLocation="none"
          autoSearch={true}
          shallow
          disabled={!isLoading && cards.length === 0}
        />
      </Suspense>

      <DigitalCardsToolbar
        query={query}
        matchCount={matching.length}
        totalCount={cards.length}
        hasNoCount={hasNoCount}
        sortMode={sortMode}
        onSortChange={setSortMode}
      />

      <CardAnnouncer />

      <SearchResultsStatus
        query={query}
        count={matching.length}
        isLoading={hasNoCount}
      />

      {hasFailed ? (
        <LoadFailed isOwnData onRetry={retry} />
      ) : (
        <DigitalCardsResults
          isLoading={isLoading}
          totalCount={cards.length}
          matching={matching}
        />
      )}
    </div>
  );
}
