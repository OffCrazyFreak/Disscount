"use client";

import { useProductOrNearby } from "@/lib/cijene-api/nearby/use-product-or-nearby";
import { getMostFrequentCategory } from "@/features/products/utils/product-utils";
import ProductUnitPriceDetails from "@/features/products/components/product-item/product-price";
import useFilteredProductPrices from "@/features/products/hooks/filters/use-filtered-product-prices";
import useProductFilters from "@/features/products/hooks/filters/use-product-filters";
import ProductQuickActions from "@/features/products/components/product-quick-actions";
import ProductPricesNotice from "@/features/products/components/forms/product-prices-notice";
import ProductSummary from "@/components/custom/product/product-summary";
import { closeModalUrl } from "@/lib/modal/modal-navigation";

interface IProductActionsSheetProps {
  open: boolean;
  ean: string;
}

/** The opener seeds the by-ean cache, so only a cold link fetches. */
export default function ProductActionsSheet({
  open,
  ean,
}: IProductActionsSheetProps) {
  const {
    selectedLocations,
    selectedSourceCities,
    allowedChains,
    locationsReady,
    haveLocationsFailed,
  } = useProductFilters({ seedPreferred: false });
  const {
    data: product,
    isLoading: productLoading,
    hasFailed: hasProductFailed,
  } = useProductOrNearby(ean);
  const {
    items,
    isLoading: pricesLoading,
    hasFailed: havePricesFailed,
    hasPartialError,
  } = useFilteredProductPrices({
    products: product ? [product] : [],
    allowedChains,
    selectedLocations,
    selectedSourceCities,
  });

  const price = items.find((item) => item.product.ean === ean)?.price ?? null;
  const isLoading =
    productLoading ||
    pricesLoading ||
    (selectedLocations.length > 0 && !locationsReady);

  return (
    <ProductQuickActions
      product={product}
      isLoading={isLoading}
      hasFailed={hasProductFailed}
      summary={
        <>
          <ProductSummary
            ean={ean}
            name={product?.name ?? null}
            brand={product?.brand}
            category={product ? getMostFrequentCategory(product) : null}
            isLoading={isLoading}
            trailing={
              product && !isLoading ? (
                <ProductUnitPriceDetails product={product} price={price} />
              ) : undefined
            }
            className="px-0 @md:px-0"
          />

          {!isLoading && (
            <ProductPricesNotice
              hasFailed={haveLocationsFailed || havePricesFailed}
              isPartial={hasPartialError}
            />
          )}
        </>
      }
      open={open}
      onOpenChange={(next) => !next && closeModalUrl()}
    />
  );
}
