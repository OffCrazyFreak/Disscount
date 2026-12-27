"use client";

import { useIsRestoring } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import ShoppingListHeader from "@/features/shopping-lists/detail/components/shopping-list-header";
import ShoppingListSections from "@/features/shopping-lists/detail/components/shopping-list-sections";
import ShoppingListInfoTable from "@/features/shopping-lists/detail/components/info/shopping-list-info-table";
import ShoppingListAccessBanner from "@/features/shopping-lists/detail/components/shopping-list-access-banner";
import ShoppingListUnavailable from "@/features/shopping-lists/detail/components/shopping-list-unavailable";
import ShoppingListUpdateStatus from "@/features/shopping-lists/detail/components/shopping-list-update-status";
import NearbyPricesNote from "@/components/custom/offline/nearby-prices-note";
import LastSyncedLabel from "@/components/custom/offline/last-synced-label";
import NotSavedOffline from "@/components/custom/common/feedback/not-saved-offline";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { useOnlineStatus } from "@/hooks/runtime/use-online-status";
import { useUser } from "@/context/user-context";
import { useShoppingListData } from "@/features/shopping-lists/detail/hooks/use-shopping-list-data";
import { isDeadListLink } from "@/lib/api/shopping-lists/is-dead-list-link";

interface IShoppingListDetailClientProps {
  listId: string;
}

/** The list id is the shareable URL, so this route is reachable signed out and every control is gated on myAccess. */
export default function ShoppingListDetailClient({
  listId,
}: IShoppingListDetailClientProps) {
  const t = useTranslations("shoppingListDetail");
  // Offline the session check fails; the owner still gets the signed-in controls.
  const { canShowAccountData: isSignedIn } = useUser();

  const {
    shoppingList,
    isLoading,
    error,
    refetch,
    listUpdatedAt,
    cheapestStores,
    averagePrices,
    storePrices,
    priceStates,
    unloadedItemIds,
    isPhoneLooking,
    itemAisles,
    nearbyPricesFrom,
    retryFailedPrices,
    isRetryingPrices,
    isPricesLoading,
  } = useShoppingListData(listId);
  // Restoring queries report idle, not loading, and the server render is always restoring.
  const isRestoring = useIsRestoring();
  const isOnline = useOnlineStatus();

  if (isLoading || isRestoring) {
    return (
      <div className="grid place-items-center">
        <BlockLoadingSpinner size={96} />
      </div>
    );
  }

  if (!shoppingList && !isOnline) {
    return (
      <NotSavedOffline
        description={t("unavailable.notSavedOffline")}
        action={
          <Button asChild variant="outline">
            <Link href="/shopping-lists">
              {t("unavailable.openSavedLists")}
            </Link>
          </Button>
        }
      />
    );
  }

  if (!shoppingList || isDeadListLink(error)) {
    return (
      <ShoppingListUnavailable
        error={error}
        onRetry={() => void refetch()}
        isSignedIn={isSignedIn}
      />
    );
  }

  return (
    <div className="space-y-8">
      {/* Unconditional, because disabled item controls point at its id with aria-describedby. */}
      <ShoppingListAccessBanner
        myAccess={shoppingList.myAccess}
        isSignedIn={isSignedIn}
      />

      <ShoppingListUpdateStatus
        shoppingList={shoppingList}
        fetchedAt={listUpdatedAt}
      />

      <section>
        <ShoppingListHeader
          shoppingList={shoppingList}
          isSignedIn={isSignedIn}
        />

        {listUpdatedAt > 0 && (
          <LastSyncedLabel
            updatedAt={listUpdatedAt}
            label={(time) => t("lastSynced", { time })}
            className="mt-1 block"
          />
        )}
        <NearbyPricesNote day={nearbyPricesFrom} className="mt-1" />
      </section>

      <section>
        <ShoppingListInfoTable
          shoppingList={shoppingList}
          averagePrices={averagePrices}
          unloadedItemIds={unloadedItemIds}
          isPhoneLooking={isPhoneLooking}
          isPricesLoading={isPricesLoading}
        />
      </section>

      <ShoppingListSections
        shoppingList={shoppingList}
        cheapestStores={cheapestStores}
        isPricesLoading={isPricesLoading}
        averagePrices={averagePrices}
        storePrices={storePrices}
        priceStates={priceStates}
        unloadedItemIds={unloadedItemIds}
        isPhoneLooking={isPhoneLooking}
        itemAisles={itemAisles}
        isRetryingPrices={isRetryingPrices}
        onRetryPrices={retryFailedPrices}
      />
    </div>
  );
}
