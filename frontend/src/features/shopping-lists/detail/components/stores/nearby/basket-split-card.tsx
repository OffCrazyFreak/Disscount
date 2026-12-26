import { useLocale, useTranslations } from "next-intl";
import StoreChainLogo from "@/components/custom/store-chain/store-chain-logo";
import type { BasketSplit } from "@/lib/api/schemas";
import type { CatalogItem } from "@/features/shopping-lists/utils/catalog-items";
import { itemForKey } from "@/features/shopping-lists/detail/utils/stores/basket-plan-request";
import { getChainLabel, getLocationLabel } from "@/utils/format/labels";
import { formatDistance } from "@/utils/geo/distance";
import { formatPrice } from "@/utils/price/price";

interface IBasketSplitCardProps {
  split: BasketSplit;
  items: CatalogItem[];
}

/** Shown only when the backend found a second stop worth 10 EUR or 10% (owner, #277). */
export default function BasketSplitCard({
  split,
  items,
}: IBasketSplitCardProps) {
  const t = useTranslations("shoppingListDetail.stores.nearby");
  const locale = useLocale();

  function euro(cents: number) {
    return formatPrice(cents / 100, locale);
  }

  return (
    <section className="rounded-xl border border-green-300 bg-green-50 px-6 py-4 shadow-sm">
      <h3 className="font-semibold text-foreground">
        {t("splitTitle", {
          saving: euro(split.saving.amountCents),
          percent: split.savingPercent / 100,
        })}
      </h3>
      <p className="mt-1 text-sm text-gray-700">
        {t("splitInstead", {
          total: euro(split.total.amountCents),
          single: euro(split.total.amountCents + split.saving.amountCents),
        })}
      </p>

      <ol className="mt-3 list-none space-y-3 text-sm">
        {split.stops.map((stop, index) => {
          const place = stop.store.address ?? getLocationLabel(stop.store.city);
          const distance =
            stop.store.distanceKm === null
              ? null
              : formatDistance(stop.store.distanceKm, locale);
          const names = stop.keys
            .map((key) => itemForKey(items, key)?.name)
            .filter(Boolean)
            .join(", ");

          return (
            <li key={`${stop.chain}:${stop.store.code}`} className="flex gap-3">
              <div className="size-8 flex-shrink-0" aria-hidden="true">
                <StoreChainLogo
                  chain={stop.chain}
                  className="size-8 rounded-sm object-contain"
                  width={64}
                  height={64}
                />
              </div>
              <div className="min-w-0">
                <p lang="hr">
                  <span className="font-semibold">
                    {index + 1}. {getChainLabel(stop.chain)}
                  </span>{" "}
                  · {[place, distance].filter(Boolean).join(" · ")}
                </p>
                <p className="text-gray-700">
                  {t("splitStop", {
                    count: stop.keys.length,
                    subtotal: euro(stop.subtotal.amountCents),
                  })}
                </p>
                <p className="text-gray-600 text-pretty">{names}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
