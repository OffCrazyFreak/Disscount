import type { ReactNode } from "react";

import ProductCard from "@/components/custom/product/product-card";
import { usePrimeProductNavigation } from "@/hooks/state/use-product-navigation";
import { useWatchlistProduct } from "@/features/watchlist/hooks/use-watchlist-product";
import type { IWatchlistItemWithProduct } from "@/lib/watchlist/watchlist-types";

interface IWatchlistItemCardProps {
  item: IWatchlistItemWithProduct;
  trailing: ReactNode;
  actions: ReactNode;
  isDimmed?: boolean;
}

/** The product card both tabs of the watchlist page share. */
export default function WatchlistItemCard({
  item,
  trailing,
  actions,
  isDimmed = false,
}: IWatchlistItemCardProps) {
  const { name, brand, quantity, category } = useWatchlistProduct(item);
  const primeProductNavigation = usePrimeProductNavigation();

  return (
    <ProductCard
      className={isDimmed ? "opacity-60" : undefined}
      ean={item.productApiId}
      name={name}
      brand={brand}
      category={category}
      quantity={quantity}
      isLoading={item.isLoading}
      onNavigate={() => primeProductNavigation(item.productApiId, item.product)}
      wrapsAside
      trailing={trailing}
      actions={
        <div className="flex flex-row-reverse flex-wrap items-center gap-2">
          {actions}
        </div>
      }
    />
  );
}
