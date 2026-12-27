"use client";

import { usePathname } from "@/i18n/navigation";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import SearchBar from "@/components/custom/search/search-bar";
import SearchBarSkeleton from "@/components/custom/search/search-bar-skeleton";
import SearchResultsStatus from "@/components/custom/live-status/search-results-status";
import LoadFailed from "@/components/custom/common/feedback/load-failed";
import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import NotSavedOffline from "@/components/custom/common/feedback/not-saved-offline";
import { useFailedAccountData } from "@/hooks/runtime/use-failed-account-data";
import { useIsAccountDataLoading } from "@/hooks/runtime/use-is-account-data-loading";
import { useIsNotSavedOffline } from "@/hooks/runtime/use-is-not-saved-offline";
import { useRetryFailedLoads } from "@/lib/load-state/use-retry-failed-loads";
import { useUser } from "@/context/user-context";
import SectionTabs from "@/components/custom/common/display/section-tabs";
import WatchlistHeader from "@/features/watchlist/components/watchlist-header";
import WatchlistList from "@/features/watchlist/components/watchlist-list";
import WatchlistSuggestions from "@/features/watchlist/components/watchlist-suggestions";
import { useWatchlistData } from "@/features/watchlist/hooks/use-watchlist-data";
import { WATCHLIST_SHOP_PARAM } from "@/utils/links/watchlist-links";

export default function WatchlistContent() {
  const t = useTranslations("watchlist");
  const pathname = usePathname();
  // Read on the client and searched shallowly, because offline a server render per keystroke would lose what was typed.
  const searchParams = useSearchParams();
  const query = searchParams.get("q") ?? "";
  const shop = searchParams.get(WATCHLIST_SHOP_PARAM);

  const {
    watchlistQuery,
    hasWatchedProducts,
    shoppingListItemsLoading,
    pinnedStoreChainCodes,
    hasPinnedStores,
    productsLoading,
    pricesLoading,
    hasPrices,
    haveSomeFailed,
    pricesUpdatedAt,
    filteredItems,
    watchedItems,
    filteredSuggestionItems,
    haveSuggestionsFailed,
  } = useWatchlistData(query);
  const isNotSavedOffline = useIsNotSavedOffline(watchlistQuery.isSuccess);
  const listLoading = useIsAccountDataLoading(watchlistQuery);
  const { hasFailed, retry } = useFailedAccountData(watchlistQuery);
  const { hasUnverifiedAccount, recheckAccount } = useUser();
  const retryFailedLoads = useRetryFailedLoads();

  function retryMissing() {
    // Until the session is checked again, nothing of the account is asked for.
    if (hasUnverifiedAccount) void recheckAccount();
    retryFailedLoads();
  }

  if (isNotSavedOffline)
    return <NotSavedOffline title={t("client.loginTitle")} />;

  // A tab only once there are suggestions, so a loading section never flashes one.
  const hasSuggestions =
    !listLoading &&
    !hasFailed &&
    !shoppingListItemsLoading &&
    (filteredSuggestionItems.length > 0 || haveSuggestionsFailed);

  return (
    <div className="space-y-4">
      <Suspense fallback={<SearchBarSkeleton submitButtonLocation="none" />}>
        <SearchBar
          placeholder={t("client.searchPlaceholder")}
          searchRoute={pathname}
          submitButtonLocation="none"
          autoSearch={true}
          shallow
          disabled={!listLoading && !hasWatchedProducts}
        />
      </Suspense>

      <SearchResultsStatus
        query={query}
        count={filteredItems.length}
        isLoading={listLoading || hasFailed || productsLoading}
      />

      <SectionTabs
        label={t("sectionNav.label")}
        tabs={[
          {
            id: "watched",
            label: t("header.title"),
            shortLabel: t("sectionNav.watchedShort"),
            content: hasFailed ? (
              <LoadFailed isOwnData onRetry={retry} />
            ) : (
              <div className="space-y-4">
                <WatchlistHeader
                  query={query}
                  itemCount={filteredItems.length}
                  pricesUpdatedAt={pricesUpdatedAt}
                  watchedItems={watchedItems}
                  shop={shop}
                  isLoading={productsLoading || pricesLoading}
                />

                {hasWatchedProducts && haveSomeFailed && (
                  <LoadFailedLine onRetry={retryMissing} />
                )}

                <WatchlistList
                  items={filteredItems}
                  isLoading={listLoading}
                  productsLoading={productsLoading}
                  query={query}
                  shop={shop}
                  prices={{ pricesLoading, hasPrices, hasPinnedStores }}
                />
              </div>
            ),
          },
          ...(hasSuggestions
            ? [
                {
                  id: "suggestions",
                  label: t("suggestions.label"),
                  shortLabel: t("sectionNav.suggestionsShort"),
                  count: filteredSuggestionItems.length,
                  content: (
                    <WatchlistSuggestions
                      items={filteredSuggestionItems}
                      pinnedStoreChainCodes={pinnedStoreChainCodes}
                      haveSomeFailed={haveSuggestionsFailed}
                      onRetry={retryMissing}
                    />
                  ),
                },
              ]
            : []),
        ]}
      />
    </div>
  );
}
