"use client";

import { memo, useId } from "react";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import StretchedCollapsibleTrigger from "@/components/custom/common/controls/stretched-collapsible-trigger";
import { Card, CardContent } from "@/components/ui/card";
import { getChainLabel } from "@/utils/format/labels";
import {
  ChainProductResponse,
  ProductResponse,
  StorePrice,
} from "@/lib/cijene-api/schemas";
import StoreItemRow from "@/features/products/detail/components/store-item/store-item-row";
import StorePricesDetails, {
  type StorePricesStatus,
} from "@/features/products/detail/components/store-item/store-prices-details";
import NearestStoreDistance from "@/components/custom/distance-sort/nearest-store-distance";
import type { INearestStore } from "@/utils/geo/nearest-chain-distance";

interface IStoreItemProps {
  store: ChainProductResponse;
  storePrices: StorePrice[];
  pricesStatus: StorePricesStatus;
  product: ProductResponse;
  /** The Zagreb date the page rendered on, so the server HTML and hydration show the same badge. */
  today: string;
  /** The day the note under the title already names, null without one */
  notedDay?: string | null;
  isExpanded?: boolean;
  onToggle?: () => void;
  /** The nearest store carrying it, while sorting by distance from a location fix. */
  nearest?: INearestStore;
}

const StoreItem = memo(
  ({
    isExpanded,
    onToggle,
    store,
    storePrices,
    pricesStatus,
    product,
    today,
    notedDay = null,
    nearest,
  }: IStoreItemProps) => {
    const id = useId();
    const describedBy = `${id}-warning ${id}-prices ${id}-action`;

    return (
      <Collapsible open={isExpanded} onOpenChange={onToggle}>
        <Card className="shadow-sm hover:shadow-md transition-shadow">
          {/* The toggle stretches over the row instead of wrapping it, so the distance can be its own button. */}
          <StoreItemRow
            store={store}
            product={product}
            name={
              <StretchedCollapsibleTrigger aria-describedby={describedBy}>
                {getChainLabel(store.chain)}
              </StretchedCollapsibleTrigger>
            }
            distance={nearest && <NearestStoreDistance nearest={nearest} />}
            id={id}
            showsPriceDate={
              store.price_date !== today && store.price_date !== notedDay
            }
            isExpanded={isExpanded}
          />

          <CollapsibleContent>
            <CardContent>
              <StorePricesDetails
                storePrices={storePrices}
                status={pricesStatus}
                product={product}
              />
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>
    );
  },
);

StoreItem.displayName = "StoreItem";

export default StoreItem;
