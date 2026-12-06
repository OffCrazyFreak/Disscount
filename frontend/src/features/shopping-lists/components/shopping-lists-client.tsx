"use client";

import { usePathname } from "@/i18n/navigation";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useIsRestoring } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { ListChecks } from "lucide-react";
import SearchBar from "@/components/custom/search/search-bar";
import SearchBarSkeleton from "@/components/custom/search/search-bar-skeleton";
import SearchResultsStatus from "@/components/custom/live-status/search-results-status";
import ShoppingListsResults from "@/features/shopping-lists/components/shopping-lists-results";
import CreateShoppingListButton from "@/features/shopping-lists/components/create-shopping-list-button";
import LoginRequired from "@/components/custom/common/feedback/login-required";
import NotSavedOffline from "@/components/custom/common/feedback/not-saved-offline";
import { useIsNotSavedOffline } from "@/hooks/runtime/use-is-not-saved-offline";
import { filterByFields } from "@/utils/format/generic";
import { shoppingListService } from "@/lib/api";
import { useUser } from "@/context/user-context";
import { openModalUrl } from "@/lib/modal/modal-navigation";
import { sortShoppingListsByRecency } from "@/lib/api/shopping-lists/sort-lists";

export default function ShoppingListsClient() {
  const t = useTranslations("shoppingLists");
  const pathname = usePathname();
  // Read on the client and searched shallowly, because offline a server render per keystroke would lose what was typed.
  const query = useSearchParams().get("q") ?? "";

  const {
    isAuthenticated,
    canShowAccountData,
    isLoading: userLoading,
  } = useUser();
  // Disabled offline, where it still returns the lists saved on this device.
  const {
    data: shoppingLists = [],
    isLoading,
    isSuccess,
  } = shoppingListService.useGetCurrentUserShoppingLists({
    enabled: isAuthenticated,
  });
  // Offline the failed session check can land before IndexedDB is read back.
  const isRestoring = useIsRestoring();
  const isNotSavedOffline = useIsNotSavedOffline(isSuccess);

  const isUserLoading = userLoading || isLoading || isRestoring;

  // The API has no defined order, so without this the list reshuffles between fetches.
  const matchingShoppingLists = filterByFields(
    sortShoppingListsByRecency(shoppingLists),
    query,
    ["title"],
  );

  if (!userLoading && !canShowAccountData) {
    return (
      <LoginRequired
        title={t("client.loginTitle")}
        description={t("client.loginDescription")}
        icon={<ListChecks className="size-12 text-primary" />}
      />
    );
  }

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
            {query.length > 0
              ? t("client.searchResults", {
                  query,
                  count: matchingShoppingLists.length,
                })
              : isUserLoading
                ? t("client.myLists")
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
          isLoading={isUserLoading}
        />

        <ShoppingListsResults
          isLoading={isUserLoading}
          shoppingLists={matchingShoppingLists}
          query={query}
        />
      </div>
    </>
  );
}
