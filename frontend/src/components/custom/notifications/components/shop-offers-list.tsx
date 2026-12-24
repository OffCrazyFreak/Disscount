import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import ShopOffersLink from "@/components/custom/notifications/components/shop-offers-link";
import { Button } from "@/components/ui/button";
import type { PriceDropDto } from "@/lib/api/types";
import { openModalUrl } from "@/lib/modal/modal-navigation";
import { groupByShop } from "@/lib/notifications/group-by-shop";

/** With nothing pinned every chain counts, which can be dozens. */
const SHOPS_WITHOUT_PINS = 5;

interface IShopOffersListProps {
  priceDrops: PriceDropDto[];
  hasPinnedStores: boolean;
  onSelect: () => void;
}

export default function ShopOffersList({
  priceDrops,
  hasPinnedStores,
  onSelect,
}: IShopOffersListProps) {
  const t = useTranslations("common.notifications");
  const [showsAll, setShowsAll] = useState(false);

  const shops = groupByShop(priceDrops);
  const isShort =
    !hasPinnedStores && !showsAll && shops.length > SHOPS_WITHOUT_PINS;

  function openPinnedStores() {
    onSelect();
    openModalUrl({ name: "settings", tab: "preference" });
  }

  return (
    <>
      {!hasPinnedStores && (
        <button
          type="button"
          onClick={openPinnedStores}
          className="flex w-full cursor-pointer items-center justify-between gap-2 border-b px-4 py-3 text-left text-sm text-green-700 transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          {t("pinStores")}
          <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
        </button>
      )}

      <ul className="divide-y">
        {(isShort ? shops.slice(0, SHOPS_WITHOUT_PINS) : shops).map((shop) => (
          <li key={shop.chain}>
            <ShopOffersLink shop={shop} onSelect={onSelect} />
          </li>
        ))}
      </ul>

      {isShort && (
        <div className="border-t p-2">
          <Button
            variant="ghost"
            className="w-full"
            onClick={() => setShowsAll(true)}
          >
            {t("allShops")}
          </Button>
        </div>
      )}
    </>
  );
}
