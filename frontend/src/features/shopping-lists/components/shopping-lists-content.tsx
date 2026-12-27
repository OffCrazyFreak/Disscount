"use client";

import { usePathname } from "@/i18n/navigation";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import SearchBar from "@/components/custom/search/search-bar";
import SearchBarSkeleton from "@/components/custom/search/search-bar-skeleton";
import SearchResultsStatus from "@/components/custom/live-status/search-results-status";
import ShoppingListsResults from "@/features/shopping-lists/components/shopping-lists-results";
import CreateShoppingListButton from "@/features/shopping-lists/components/create-shopping-list-button";
import LoadFailed from "@/components/custom/common/feedback/load-failed";
import NotSavedOffline from "@/components/custom/common/feedback/not-saved-offline";
import { useHasAccountDataFailed } from "@/hooks/runtime/use-has-account-data-failed";
import { useIsAccountDataLoading } from "@/hooks/runtime/use-is-account-data-loading";
import { useIsNotSavedOffline } from "@/hooks/runtime/use-is-not-saved-offline";
import { filterByFields } from "@/utils/format/generic";
import { shoppingListService } from "@/lib/api";
import { useUser } from "@/context/user-context";
import { openModalUrl } from "@/lib/modal/modal-navigation";
import { sortShoppingListsByRecency } from "@/lib/api/shopping-lists/sort-lists";

export default function ShoppingListsContent() {
  const t = useTranslations("shoppingLists");
  const pathname = usePathname();
  // Read on the client and searched shallowly, because offline a server render per keystroke would lose what was typed.
  const query = useSearchParams().get("q") ?? "";

  const { isAuthenticated } = useUser();
  // Disabled offline, where it still returns the lists saved on this device.
  const listsQuery = shoppingListService.useGetCurrentUserShoppingLists({
    enabled: isAuthenticated,
  });
  const shoppingLists = listsQuery.data ?? [];
  const isNotSavedOffline = useIsNotSavedOffline(listsQuery.isSuccess);

  const isUserLoading = useIsAccountDataLoading(listsQuery);
  const hasFailed = useHasAccountDataFailed(listsQuery);
  const hasNoCount = isUserLoading || hasFailed;

  // The API has no defined order, so without this the list reshuffles between fetches.
  const matchingShoppingLists = filterByFields(
    sortShoppingListsByRecency(shoppingLists),
    query,
    ["title"],
  );

  if (isNotSavedOffline)
    return <NotSavedOffline title={t("client.loginTitle")} />;

  return (
    <>
      <div className="space-y-4">
        <Suspense fallback={<SearchBarSkeleton submitButtonLocation="none" />}>
          <SearchBar
            placeholder={t("client.searchPlaceholder")}
            searchRoute={pathname}
            submitButtonLocation="none"
            autoSearch={true}
            shallow
            disabled={!isUserLoading && shoppingLists.length === 0}
          />
        </Suspense>

        <div className="flex items-center justify-between gap-4">
          <h3>
            {hasNoCount
              ? t("client.myLists")
              : query.length > 0
                ? t("client.searchResults", {
                    query,
                    count: matchingShoppingLists.length,
                  })
                : t("client.myListsWithCount", {
                    count: matchingShoppingLists.length,
                  })}
          </h3>

          <CreateShoppingListButton
            onCreateClick={() =>
              openModalUrl({ name: "shopping-list", action: "new" })
            }
          />
        </div>

        <SearchResultsStatus
          query={query}
          count={matchingShoppingLists.length}
          isLoading={hasNoCount}
        />

        {hasFailed ? (
          <LoadFailed onRetry={() => void listsQuery.refetch()} />
        ) : (
          <ShoppingListsResults
            isLoading={isUserLoading}
            shoppingLists={matchingShoppingLists}
            query={query}
          />
        )}
      </div>
    </>
  );
}
