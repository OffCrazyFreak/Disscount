"use client";

import { usePathname } from "@/i18n/navigation";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useIsRestoring } from "@tanstack/react-query";
import { Eye } from "lucide-react";
import { useTranslations } from "next-intl";
import SearchBar from "@/components/custom/search/search-bar";
import SearchBarSkeleton from "@/components/custom/search/search-bar-skeleton";
import SearchResultsStatus from "@/components/custom/live-status/search-results-status";
import LoginRequired from "@/components/custom/common/feedback/login-required";
import NotSavedOffline from "@/components/custom/common/feedback/not-saved-offline";
import { useIsNotSavedOffline } from "@/hooks/runtime/use-is-not-saved-offline";
import SectionTabs from "@/components/custom/common/display/section-tabs";
import WatchlistHeader from "@/features/watchlist/components/watchlist-header";
import WatchlistList from "@/features/watchlist/components/watchlist-list";
import WatchlistSuggestions from "@/features/watchlist/components/watchlist-suggestions";
import { useMarkPriceDropsSeen } from "@/features/watchlist/hooks/use-mark-price-drops-seen";
import { useWatchlistData } from "@/features/watchlist/hooks/use-watchlist-data";
import { WATCHLIST_SHOP_PARAM } from "@/utils/links/watchlist-links";

export default function WatchlistClient() {
  const t = useTranslations("watchlist");
  const pathname = usePathname();
  // Read on the client and searched shallowly, because offline a server render per keystroke would lose what was typed.
  const searchParams = useSearchParams();
  const query = searchParams.get("q") ?? "";
  const shop = searchParams.get(WATCHLIST_SHOP_PARAM);

  useMarkPriceDropsSeen();

  const {
    canShowAccountData,
    userLoading,
    watchlistLoading,
    isWatchlistLoaded,
    hasWatchedProducts,
    shoppingListItemsLoading,
    pinnedStoreChainCodes,
    hasPinnedStores,
    productsLoading,
    pricesLoading,
    hasPrices,
    pricesUpdatedAt,
    filteredItems,
    watchedItems,
    filteredSuggestionItems,
  } = useWatchlistData(query);
  // Offline the failed session check can land before IndexedDB is read back.
  const isRestoring = useIsRestoring();
  const isNotSavedOffline = useIsNotSavedOffline(isWatchlistLoaded);

  if (!userLoading && !canShowAccountData) {
    return (
      <LoginRequired
        title={t("client.loginTitle")}
        description={t("client.loginDescription")}
        icon={<Eye className="size-12 text-primary" />}
      />
    );
  }

  if (isNotSavedOffline)
    return <NotSavedOffline title={t("client.loginTitle")} />;

  const listLoading = userLoading || watchlistLoading || isRestoring;
  // A tab only once there are suggestions, so a loading section never flashes one.
  const hasSuggestions =
    !listLoading &&
    !shoppingListItemsLoading &&
    filteredSuggestionItems.length > 0;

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
        isLoading={listLoading || productsLoading}
      />

      <SectionTabs
        label={t("sectionNav.label")}
        tabs={[
          {
            id: "watched",
            label: t("header.title"),
            shortLabel: t("sectionNav.watchedShort"),
            content: (
              <div className="space-y-4">
                <WatchlistHeader
                  query={query}
                  itemCount={filteredItems.length}
                  pricesUpdatedAt={pricesUpdatedAt}
                  watchedItems={watchedItems}
                  shop={shop}
                  isLoading={productsLoading || pricesLoading}
                />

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
