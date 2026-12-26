"use client";

import { useId } from "react";
import { ShoppingListDto } from "@/lib/api/types";
import ShoppingListStoreItem from "@/features/shopping-lists/detail/components/stores/shopping-list-store-card";
import { useUser } from "@/context/user-context";
import { useStoreChainAnalysis } from "@/features/shopping-lists/detail/hooks/use-store-chain-analysis";
import ShoppingListStoresBody from "@/features/shopping-lists/detail/components/stores/shopping-list-stores-body";
import StoreOptimizeSelect from "@/features/shopping-lists/detail/components/stores/store-optimize-select";
import DistanceSortNote from "@/components/custom/distance-sort/distance-sort-note";
import StoreHoursProvider from "@/components/custom/store-hours/store-hours-context";
import { useStoreHoursNow } from "@/components/custom/store-hours/use-store-hours-now";
import { useStoreOptimizeMode } from "@/features/shopping-lists/detail/hooks/use-store-optimize-mode";
import NearbyStoresPlan from "@/features/shopping-lists/detail/components/stores/nearby/nearby-stores-plan";

interface IShoppingListStoreSummaryProps {
  shoppingList: ShoppingListDto;
  /** From the rows' price states, so the summary and the list banner never disagree. */
  hasFailedPrices: boolean;
}

export default function ShoppingListStoreSummary({
  shoppingList,
  hasFailedPrices,
}: IShoppingListStoreSummaryProps) {
  // Shared with the section bar, so the link and the heading always read the same.
  const { accountUser } = useUser();

  const sortNoteId = useId();
  const distance = useStoreOptimizeMode();
  // Chain cards show hours only for the nearest store, so only once one is named.
  const hours = useStoreHoursNow({
    enabled: distance.shownNearestStores !== undefined,
  });

  const {
    allChains,
    productsLoading,
    productsData,
    nearbyDay,
    storesWithLowestPriceItems,
    storesWithHighestPriceItems,
    absolutePrices,
    sortedChains,
  } = useStoreChainAnalysis({
    shoppingList,
    pinnedStores: accountUser?.pinnedStores,
    optimizeBy: distance.sortMode,
    distanceByChain: distance.distanceByChain,
  });

  const hasItems = !!shoppingList.items && shoppingList.items.length > 0;
  // Any item still to buy, plain ones too: only unpriced ones left means "no prices".
  const hasActiveItems =
    shoppingList.items?.some((item) => !item.isChecked) ?? false;

  // With a position, real stores nearby replace the chain ranking (owner, #277).
  if (distance.state === "ready" && distance.origin) {
    return (
      <ShoppingListStoresBody
        isLoading={false}
        hasItems={hasItems}
        hasActiveItems={hasActiveItems}
        hasError={false}
        hasChains
      >
        <NearbyStoresPlan
          shoppingList={shoppingList}
          origin={distance.origin}
          towns={distance.towns}
          onPickTown={distance.chooseTown}
          isNoted={nearbyDay !== null}
        />
      </ShoppingListStoresBody>
    );
  }

  return (
    <StoreHoursProvider hours={hours}>
      <div className="space-y-2">
        <ShoppingListStoresBody
          isLoading={productsLoading}
          hasItems={hasItems}
          hasActiveItems={hasActiveItems}
          hasError={hasFailedPrices}
          hasChains={allChains.length > 0}
        >
          <div className="space-y-4">
            <StoreOptimizeSelect
              value={distance.chosen}
              onValueChange={distance.choose}
              describedById={sortNoteId}
            />

            <DistanceSortNote
              id={sortNoteId}
              state={distance.state}
              origin={distance.origin}
              towns={distance.towns}
              onPickTown={distance.chooseTown}
            />

            {sortedChains.map((chain) => (
              <ShoppingListStoreItem
                key={chain.chain}
                chain={chain}
                shoppingList={shoppingList}
                absoluteMinPrice={absolutePrices.min}
                absoluteMaxPrice={absolutePrices.max}
                productsData={productsData}
                hasLowestPriceItem={storesWithLowestPriceItems.has(chain.chain)}
                hasHighestPriceItem={storesWithHighestPriceItems.has(
                  chain.chain,
                )}
                notedDay={nearbyDay}
                nearest={distance.shownNearestStores?.get(chain.chain)}
              />
            ))}
          </div>
        </ShoppingListStoresBody>
      </div>
    </StoreHoursProvider>
  );
}
