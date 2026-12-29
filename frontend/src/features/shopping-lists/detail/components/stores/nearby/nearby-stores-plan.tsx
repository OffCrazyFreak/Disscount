"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import LabeledSelect from "@/components/custom/common/controls/labeled-select";
import NearbyPricesNote from "@/components/custom/offline/nearby-prices-note";
import TownPicker from "@/components/custom/distance-sort/town-picker";
import { useBasketPlanOrPhone } from "@/features/shopping-lists/detail/hooks/use-basket-plan-or-phone";
import type { ShoppingListDto } from "@/lib/api/types";
import type { IDistanceOrigin } from "@/hooks/geo/use-distance-origin";
import { useTownLabel } from "@/hooks/geo/use-town-label";
import type { IStoreTown } from "@/utils/geo/store-towns";
import { formatDistance } from "@/utils/geo/distance";
import { itemsToCompare } from "@/features/shopping-lists/utils/catalog-items";
import {
  basketPlanRequest,
  DEFAULT_NEARBY_RADIUS_KM,
  MAX_PLANNED_ITEMS,
  NEARBY_RADII_KM,
  type NearbyRadiusKm,
} from "@/features/shopping-lists/detail/utils/stores/basket-plan-request";
import { basketDifference } from "@/features/shopping-lists/detail/utils/stores/nearby-basket-plan";
import BasketSplitCard from "@/features/shopping-lists/detail/components/stores/nearby/basket-split-card";
import NearbyStoreCard from "@/features/shopping-lists/detail/components/stores/nearby/nearby-store-card";

interface INearbyStoresPlanProps {
  shoppingList: ShoppingListDto;
  origin: IDistanceOrigin;
  towns: IStoreTown[];
  onPickTown: (town: string) => void;
  /** The list already says that it shows saved prices */
  isNoted: boolean;
}

function hasUnpricedItems(shoppingList: ShoppingListDto, count: number) {
  return (
    count > MAX_PLANNED_ITEMS ||
    Boolean(shoppingList.items?.some((item) => !item.isChecked && !item.ean))
  );
}

/** Real stores near the shopper, cheapest whole list first, replacing the chain ranking (owner, #277). */
export default function NearbyStoresPlan({
  shoppingList,
  origin,
  towns,
  onPickTown,
  isNoted,
}: INearbyStoresPlanProps) {
  const t = useTranslations("shoppingListDetail.stores.nearby");
  const tStores = useTranslations("shoppingListDetail.stores");
  const locale = useLocale();
  const townLabel = useTownLabel();
  const [radiusKm, setRadiusKm] = useState<NearbyRadiusKm>(
    DEFAULT_NEARBY_RADIUS_KM,
  );

  const items = useMemo(
    () => itemsToCompare(shoppingList.items),
    [shoppingList.items],
  );
  const request = useMemo(
    () => basketPlanRequest(shoppingList.items, origin, radiusKm),
    [shoppingList.items, origin, radiusKm],
  );
  const plan = useBasketPlanOrPhone(request);

  const radius = formatDistance(radiusKm, locale);
  const stores = plan.data?.stores ?? [];
  const first = stores[0];
  const hasExcludedItems = hasUnpricedItems(shoppingList, items.length);
  const isUpdating = plan.isPlaceholderData;

  const hasFailed = plan.isError && plan.data === undefined;

  function stateMessage() {
    if (request === null) return tStores("noPrices");
    if (plan.isPending && plan.isPaused && !plan.isLooking) return t("offline");
    if (plan.isPending) return t("loading");
    if (hasFailed) return null;
    if (isUpdating) return null;
    if (plan.data === null) return t("unknownProducts");
    if (stores.length === 0) return t("empty", { radius });
    return null;
  }

  const message = stateMessage();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-sm text-gray-700 text-pretty">
            <MapPin
              className="mr-1.5 inline size-4 align-[-3px] text-green-600"
              aria-hidden="true"
            />
            {origin.town
              ? t("fromTown", {
                  radius,
                  town: townLabel({ ...origin, name: origin.town }),
                })
              : t("fromLocation", { radius })}
          </p>
          {towns.length > 0 && (
            <TownPicker isChange towns={towns} onPick={onPickTown} />
          )}
        </div>

        <LabeledSelect
          label={t("radius")}
          value={String(radiusKm)}
          onValueChange={(value) =>
            setRadiusKm(Number(value) as NearbyRadiusKm)
          }
          options={NEARBY_RADII_KM.map((km) => ({
            value: String(km),
            label: t("radiusOption", { km }),
          }))}
        />
      </div>

      {plan.phoneDay && !isNoted && <NearbyPricesNote day={plan.phoneDay} />}

      {items.length > MAX_PLANNED_ITEMS && (
        <p className="text-sm text-gray-600">
          {t("truncated", { count: MAX_PLANNED_ITEMS })}
        </p>
      )}

      <div role="status" className="text-center text-gray-600">
        {plan.isPending &&
          (!plan.isPaused || plan.isLooking) &&
          request !== null && <BlockLoadingSpinner />}
        {plan.missingLocations && (
          <p className="text-sm text-pretty">{t("missingLocations")}</p>
        )}
        {message && <p className="p-2 text-pretty">{message}</p>}
      </div>

      {hasFailed && (
        <LoadFailedLine
          message={t("error")}
          onRetry={() => void plan.refetch()}
        />
      )}

      {/* A new distance or list keeps the last answer dimmed until its own lands. */}
      <div
        aria-busy={isUpdating}
        className={cn(
          "space-y-4 transition-opacity motion-reduce:transition-none",
          isUpdating && "opacity-50",
        )}
      >
        {plan.data?.split && (
          <BasketSplitCard split={plan.data.split} items={items} />
        )}

        {first &&
          stores.map((store, index) => (
            <NearbyStoreCard
              key={`${store.chain}:${store.store.code}`}
              store={store}
              items={items}
              itemCount={plan.data?.itemCount ?? items.length}
              hasExcludedItems={isUpdating ? null : hasExcludedItems}
              cheaperBy={isUpdating ? null : basketDifference(first, store)}
              isFirst={!isUpdating && index === 0}
            />
          ))}
      </div>
    </div>
  );
}
