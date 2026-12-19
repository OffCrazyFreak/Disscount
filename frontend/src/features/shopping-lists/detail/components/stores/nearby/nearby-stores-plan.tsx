"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import LabeledSelect from "@/components/custom/common/controls/labeled-select";
import TownPicker from "@/components/custom/distance-sort/town-picker";
import { useBasketPlan } from "@/lib/api/basket-plans";
import type { ShoppingListDto } from "@/lib/api/types";
import type { IDistanceOrigin } from "@/hooks/geo/use-distance-origin";
import { useTownLabel } from "@/hooks/geo/use-town-label";
import type { IStoreTown } from "@/utils/geo/store-towns";
import { formatDistance } from "@/utils/geo/distance";
import { itemsToCompare } from "@/features/shopping-lists/utils/catalog-items";
import {
  basketPlanRequest,
  DEFAULT_NEARBY_RADIUS_KM,
  NEARBY_RADII_KM,
  type NearbyRadiusKm,
} from "@/features/shopping-lists/detail/utils/stores/basket-plan-request";
import BasketSplitCard from "@/features/shopping-lists/detail/components/stores/nearby/basket-split-card";
import NearbyStoreCard from "@/features/shopping-lists/detail/components/stores/nearby/nearby-store-card";

interface INearbyStoresPlanProps {
  shoppingList: ShoppingListDto;
  origin: IDistanceOrigin;
  towns: IStoreTown[];
  onPickTown: (town: string) => void;
}

/** Real stores near the shopper, cheapest whole list first, replacing the chain ranking (owner, #277). */
export default function NearbyStoresPlan({
  shoppingList,
  origin,
  towns,
  onPickTown,
}: INearbyStoresPlanProps) {
  const t = useTranslations("shoppingListDetail.stores.nearby");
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
  const plan = useBasketPlan(request);

  const radius = formatDistance(radiusKm, locale);
  const stores = plan.data?.stores ?? [];
  const cheapestCents = stores[0]?.total.amountCents ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p role="status" className="text-sm text-gray-700 text-pretty">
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

      {plan.isPending && (
        <div className="grid place-items-center gap-2">
          <BlockLoadingSpinner />
          <p className="text-sm text-gray-600">{t("loading")}</p>
        </div>
      )}

      {plan.isError && plan.data === undefined && (
        <div className="flex flex-col items-center gap-2 p-2 text-center">
          <p className="text-gray-600">{t("error")}</p>
          <Button variant="outline" onClick={() => void plan.refetch()}>
            {t("retry")}
          </Button>
        </div>
      )}

      {plan.data !== undefined && stores.length === 0 && (
        <p className="p-2 text-center text-gray-600">
          {t("empty", { radius })}
        </p>
      )}

      {plan.data?.split && (
        <BasketSplitCard split={plan.data.split} items={items} />
      )}

      {stores.map((store, index) => (
        <NearbyStoreCard
          key={`${store.chain}:${store.store.code}`}
          store={store}
          items={items}
          cheapestCents={cheapestCents}
          isCheapest={index === 0}
        />
      ))}
    </div>
  );
}
