"use client";

import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowBigDownDash, ChevronDown, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import StoreChainLogo from "@/components/custom/store-chain/store-chain-logo";
import StretchedCollapsibleTrigger from "@/components/custom/common/controls/stretched-collapsible-trigger";
import type { BasketStore } from "@/lib/api/schemas";
import type { CatalogItem } from "@/features/shopping-lists/utils/catalog-items";
import NearbyStoreItemsTable from "@/features/shopping-lists/detail/components/stores/nearby/nearby-store-items-table";
import { getChainLabel, getLocationLabel } from "@/utils/format/labels";
import { formatDate } from "@/utils/format/strings";
import { formatDistance } from "@/utils/geo/distance";
import { formatPrice } from "@/utils/price/price";
import { cn } from "@/lib/utils";

interface INearbyStoreCardProps {
  store: BasketStore & { priceDay?: string };
  items: CatalogItem[];
  /** How many products the plan priced, the backend's count after merging repeated ones. */
  itemCount: number;
  /** Cents above the first store, null when the products differ. */
  cheaperBy: number | null;
  isFirst: boolean;
  hasExcludedItems: boolean | null;
}

export default function NearbyStoreCard({
  store,
  items,
  itemCount,
  cheaperBy,
  isFirst,
  hasExcludedItems,
}: INearbyStoreCardProps) {
  const t = useTranslations("shoppingListDetail.stores");
  const locale = useLocale();
  const { priceDay } = store;
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);

  const place = store.store.address ?? getLocationLabel(store.store.city);
  const distance =
    store.store.distanceKm === null
      ? null
      : formatDistance(store.store.distanceKm, locale);
  const missing = store.missingKeys.length;

  return (
    <Card className="shadow-sm hover:shadow-md transition-shadow py-0">
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CardHeader className="relative isolate flex items-center justify-between gap-4 py-4">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <div
              className="flex-shrink-0 size-12 sm:size-16 rounded-sm overflow-hidden shadow-sm"
              aria-hidden="true"
            >
              <StoreChainLogo
                chain={store.chain}
                className="object-contain w-full h-full"
              />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {isFirst && (
                  <span className="contents">
                    <ArrowBigDownDash
                      className="size-5 text-green-600 flex-shrink-0"
                      aria-hidden="true"
                    />
                    <span id={`${id}-cheapest`} className="sr-only">
                      {missing > 0 || hasExcludedItems
                        ? t("nearby.mostFound")
                        : t("nearby.cheapest")}
                    </span>
                  </span>
                )}

                <h3 lang="hr" className="font-semibold text-foreground">
                  <StretchedCollapsibleTrigger
                    aria-describedby={`${isFirst ? `${id}-cheapest ` : ""}${id}-details`}
                  >
                    {getChainLabel(store.chain)}
                  </StretchedCollapsibleTrigger>
                </h3>

                {missing > 0 && (
                  <Badge variant="warningSoft">
                    <TriangleAlert className="size-4 mr-1" aria-hidden="true" />
                    {t("nearby.missing", { missing, total: itemCount })}
                  </Badge>
                )}
              </div>

              <div id={`${id}-details`}>
                <p lang="hr" className="text-sm text-gray-600">
                  {[place, distance].filter(Boolean).join(" · ")}
                </p>

                <p className="mt-1 flex flex-wrap gap-x-3 text-sm">
                  <span className="font-semibold text-gray-900 whitespace-nowrap">
                    {t("nearby.total", {
                      price: formatPrice(store.total.amountCents / 100, locale),
                    })}
                  </span>
                  {priceDay && (
                    <span className="text-gray-600">
                      {t("dataFrom", {
                        date: formatDate(priceDay, locale),
                      })}
                    </span>
                  )}
                  {missing === 0 && hasExcludedItems !== null && (
                    <span className="text-gray-700 whitespace-nowrap">
                      {hasExcludedItems
                        ? t("nearby.allCompared")
                        : t("nearby.allItems")}
                    </span>
                  )}
                  {cheaperBy !== null && cheaperBy > 0 && (
                    <span className="text-gray-600 whitespace-nowrap">
                      <span aria-hidden="true">
                        {t("nearby.moreThanCheapest", {
                          difference: formatPrice(cheaperBy / 100, locale),
                        })}
                      </span>
                      <span className="sr-only">
                        {t("nearby.moreThanCheapestLabel", {
                          difference: formatPrice(cheaperBy / 100, locale),
                        })}
                      </span>
                    </span>
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-4">
            <p
              className="hidden sm:inline text-gray-700 text-sm text-right"
              aria-hidden="true"
            >
              {t("nearby.contents")}
            </p>

            <ChevronDown
              className={cn(
                "size-8 text-gray-500 transition-transform motion-reduce:transition-none flex-shrink-0",
                isOpen && "rotate-180",
              )}
              aria-hidden="true"
            />
          </div>
        </CardHeader>

        <CollapsibleContent>
          <CardContent className="pt-0">
            <NearbyStoreItemsTable store={store} items={items} />
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
