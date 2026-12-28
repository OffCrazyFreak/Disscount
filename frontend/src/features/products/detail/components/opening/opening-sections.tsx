import { Card } from "@/components/ui/card";
import { useUser } from "@/context/user-context";
import { useIsMobile } from "@/hooks/use-mobile";
import OpeningSort from "@/features/products/detail/components/opening/opening-sort";
import OpeningTabs from "@/features/products/detail/components/opening/opening-tabs";
import PricesPublishedOn from "@/features/products/detail/components/prices-published-on";
import StoreItemRow from "@/features/products/detail/components/store-item/store-item-row";
import { compareProductChains } from "@/features/products/utils/prices/product-chain-sort";
import type { ProductResponse } from "@/lib/cijene-api/schemas";
import { getChainLabel } from "@/utils/format/labels";
import { zagrebClock } from "@/lib/store-hours/zagreb-clock";

// As many as fit on the screen under the rest; the page brings the others.
const SHOWN_CHAINS = { phone: 3, wide: 8 };

interface IOpeningSectionsProps {
  product: ProductResponse;
}

export default function OpeningSections({ product }: IOpeningSectionsProps) {
  const { accountUser } = useUser();
  const isMobile = useIsMobile();
  const today = zagrebClock(new Date()).date;

  const pinnedStoreIds =
    accountUser?.pinnedStores?.map((store) => store.storeApiId) ?? [];
  const chains = [...product.chains]
    .sort((a, b) => compareProductChains(a, b, pinnedStoreIds, "stores"))
    .slice(0, isMobile ? SHOWN_CHAINS.phone : SHOWN_CHAINS.wide);

  return (
    <div className="space-y-4">
      <OpeningTabs chainCount={product.chains.length} />

      <PricesPublishedOn product={product} />

      <OpeningSort />

      {chains.map((chain) => (
        <Card key={chain.chain} className="shadow-sm">
          <StoreItemRow
            store={chain}
            product={product}
            name={getChainLabel(chain.chain)}
            id={`opening-${chain.chain}`}
            showsPriceDate={chain.price_date !== today}
          />
        </Card>
      ))}
    </div>
  );
}
