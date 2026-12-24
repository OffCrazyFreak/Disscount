import { useTranslations } from "next-intl";

import StoreChainLogo from "@/components/custom/store-chain/store-chain-logo";
import WatchlistItem from "@/features/watchlist/components/item/watchlist-item";
import type { IShopItem } from "@/features/watchlist/utils/split-by-shop";
import type { IPriceContext } from "@/lib/watchlist/watchlist-types";
import { getChainLabel } from "@/utils/format/labels";

interface IWatchlistShopOffersProps {
  shop: string;
  items: IShopItem[];
  prices: IPriceContext;
  /** The other products follow, and need a heading of their own. */
  hasOthers: boolean;
}

/** The shop tapped in the bell, with its own prices, above everything else. */
export default function WatchlistShopOffers({
  shop,
  items,
  prices,
  hasOthers,
}: IWatchlistShopOffersProps) {
  const t = useTranslations("watchlist.shopView");
  // Two barcodes of one product share an offer, and the bell counts it once.
  const offerCount = new Set(items.map(({ item }) => item.offer?.id)).size;

  return (
    <>
      {/* Above the first row's stretched link, which reaches up over this header. */}
      <div className="relative z-10 flex items-center gap-3 px-1 pb-2">
        <span
          className="relative size-8 shrink-0 overflow-hidden rounded-sm border bg-white"
          aria-hidden="true"
        >
          <StoreChainLogo
            chain={shop}
            width={32}
            height={32}
            className="object-contain"
          />
        </span>

        <h3 className="min-w-0 flex-1 truncate font-semibold" lang="hr">
          {getChainLabel(shop)}
        </h3>

        <p className="shrink-0 text-sm text-muted-foreground">
          {t("cheaperCount", { count: offerCount })}
        </p>
      </div>

      {items.map(({ item }) => (
        <WatchlistItem
          key={item.productApiId}
          item={item}
          prices={prices}
          shopChain={shop}
        />
      ))}

      {hasOthers && (
        <h3 className="relative z-10 mt-6 border-t px-1 pt-4 text-muted-foreground">
          {t("others")}
        </h3>
      )}
    </>
  );
}
