import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronDown, TriangleAlert } from "lucide-react";

import MediaRow from "@/components/custom/common/display/media-row";
import StoreChainLogo from "@/components/custom/store-chain/store-chain-logo";
import { Badge } from "@/components/ui/badge";
import { useUser } from "@/context/user-context";
import StorePriceSummary from "@/features/products/detail/components/store-item/store-price-summary";
import type {
  ChainProductResponse,
  ProductResponse,
} from "@/lib/cijene-api/schemas";
import { cn } from "@/lib/utils";
import { formatDate } from "@/utils/format/strings";

interface IStoreItemRowProps {
  store: ChainProductResponse;
  product: ProductResponse;
  name: ReactNode;
  distance?: ReactNode;
  /** Its warning, prices and action get ids that start with this, for the control that opens the row. */
  id: string;
  showsPriceDate: boolean;
  isExpanded?: boolean;
}

export default function StoreItemRow({
  store,
  product,
  name,
  distance,
  id,
  showsPriceDate,
  isExpanded,
}: IStoreItemRowProps) {
  const t = useTranslations("productDetail.storeItem");
  const locale = useLocale();
  const { accountUser } = useUser();
  const pinnedStores = accountUser?.pinnedStores ?? [];
  const isPreferred = pinnedStores.some(
    ({ storeApiId }) => storeApiId === store.chain,
  );

  return (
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
              !isPreferred && pinnedStores.length > 0 && "opacity-40",
            )}
          />
        </div>
      }
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-semibold text-foreground">{name}</h3>

            {distance}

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
  );
}
