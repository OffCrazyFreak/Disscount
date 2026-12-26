"use client";

import { memo, useId } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronDown, TriangleAlert } from "lucide-react";
import MediaRow from "@/components/custom/common/display/media-row";
import StoreChainLogo from "@/components/custom/store-chain/store-chain-logo";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import StretchedCollapsibleTrigger from "@/components/custom/common/controls/stretched-collapsible-trigger";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getChainLabel } from "@/utils/format/labels";
import { cn } from "@/lib/utils";
import {
  ChainProductResponse,
  ProductResponse,
  StorePrice,
} from "@/lib/cijene-api/schemas";
import { formatDate } from "@/utils/format/strings";
import { useUser } from "@/context/user-context";
import StorePriceSummary from "@/features/products/detail/components/store-item/store-price-summary";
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
    const t = useTranslations("productDetail.storeItem");
    const locale = useLocale();
    const { accountUser } = useUser();
    const id = useId();

    const isPreferred =
      accountUser?.pinnedStores?.some((s) => s.storeApiId === store.chain) ||
      false;

    const showsPriceDate =
      store.price_date !== today && store.price_date !== notedDay;
    const describedBy = `${id}-warning ${id}-prices ${id}-action`;

    return (
      <Collapsible open={isExpanded} onOpenChange={onToggle}>
        <Card className="shadow-sm hover:shadow-md transition-shadow">
          {/* The toggle stretches over the row instead of wrapping it, so the distance can be its own button. */}
          <MediaRow
            className="relative isolate p-3 sm:p-4"
            // The height of the name and price lines, so a wrapped heading never grows the logo.
            mediaClassName="h-18 self-center sm:h-13"
            media={
              <div aria-hidden="true">
                <StoreChainLogo
                  chain={store.chain}
                  className={cn(
                    "size-full rounded-xl object-contain shadow-sm",
                    !isPreferred &&
                      (accountUser?.pinnedStores?.length ?? 0) > 0 &&
                      "opacity-40",
                  )}
                />
              </div>
            }
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-semibold text-foreground">
                    <StretchedCollapsibleTrigger aria-describedby={describedBy}>
                      {getChainLabel(store.chain)}
                    </StretchedCollapsibleTrigger>
                  </h3>

                  {nearest && <NearestStoreDistance nearest={nearest} />}

                  <div id={`${id}-warning`} className="flex items-center gap-3">
                    {showsPriceDate && (
                      <Badge variant="warningSoft">
                        <TriangleAlert className="size-4 mr-1" />
                        {t("dataFrom", {
                          date: formatDate(store.price_date, locale),
                        })}
                      </Badge>
                    )}
                  </div>
                </div>

                <div id={`${id}-prices`} className="mt-2">
                  <StorePriceSummary store={store} product={product} />
                </div>
              </div>

              <div className="flex items-center justify-end gap-4">
                <p
                  id={`${id}-action`}
                  className="hidden sm:inline text-gray-700 text-sm text-pretty text-right"
                >
                  {t("pricesByLocation")}
                </p>

                <ChevronDown
                  className={cn(
                    "size-8 text-gray-500 transition-transform motion-reduce:transition-none",
                    isExpanded && "rotate-180",
                  )}
                  aria-hidden="true"
                />
              </div>
            </div>
          </MediaRow>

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
