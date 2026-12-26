"use client";

import { memo, useState } from "react";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { Card, CardContent } from "@/components/ui/card";
import { ShoppingListDto } from "@/lib/api/types";
import { useUser } from "@/context/user-context";
import ShoppingListItemsTable from "@/features/shopping-lists/detail/components/stores/shopping-list-items-table";
import { ProductResponse } from "@/lib/cijene-api/schemas";
import { ChainSummary } from "@/features/shopping-lists/detail/typings/store-chain-types";
import { getStoreCardMetrics } from "@/features/shopping-lists/detail/utils/stores/store-card-utils";
import type { INearestStore } from "@/utils/geo/nearest-chain-distance";
import StoreCardHeader from "@/features/shopping-lists/detail/components/stores/store-card-header";

interface IShoppingListStoreItemProps {
  chain: ChainSummary;
  shoppingList: ShoppingListDto;
  absoluteMinPrice: number;
  absoluteMaxPrice: number;
  productsData: ProductResponse[];
  hasLowestPriceItem: boolean;
  hasHighestPriceItem: boolean;
  /** The day the note above the list already names, null without one */
  notedDay: string | null;
  /** The chain's nearest store, while sorting by distance from a location fix. */
  nearest?: INearestStore;
}

function ShoppingListStoreItemComponent({
  chain,
  shoppingList,
  absoluteMinPrice,
  absoluteMaxPrice,
  productsData,
  hasLowestPriceItem,
  hasHighestPriceItem,
  notedDay,
  nearest,
}: IShoppingListStoreItemProps) {
  const { accountUser } = useUser();
  const [expandedStore, setExpandedStore] = useState<string | null>(null);

  function toggleStoreExpansion(chainCode: string) {
    setExpandedStore((prev: string | null) =>
      prev === chainCode ? null : chainCode,
    );
  }

  const metrics = getStoreCardMetrics({
    chain,
    shoppingList,
    absoluteMinPrice,
    absoluteMaxPrice,
    pinnedStores: accountUser?.pinnedStores,
    notedDay,
  });

  return (
    <Card className="shadow-sm hover:shadow-md transition-shadow py-0">
      <Collapsible
        open={expandedStore === chain.chain}
        onOpenChange={() => toggleStoreExpansion(chain.chain)}
      >
        <StoreCardHeader
          chain={chain}
          metrics={metrics}
          pinnedStoresCount={accountUser?.pinnedStores?.length ?? 0}
          hasLowestPriceItem={hasLowestPriceItem}
          hasHighestPriceItem={hasHighestPriceItem}
          isExpanded={expandedStore === chain.chain}
          nearest={nearest}
        />

        <CollapsibleContent>
          <CardContent className="pt-0">
            <ShoppingListItemsTable
              chain={chain}
              shoppingList={shoppingList}
              productsData={productsData}
            />
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

ShoppingListStoreItemComponent.displayName = "ShoppingListStoreItem";
const ShoppingListStoreItem = memo(ShoppingListStoreItemComponent);

export default ShoppingListStoreItem;
