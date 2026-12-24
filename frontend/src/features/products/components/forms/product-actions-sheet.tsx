"use client";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useProductOrNearby } from "@/lib/cijene-api/nearby/use-product-or-nearby";
import { getMostFrequentCategory } from "@/features/products/utils/product-utils";
import ProductUnitPriceDetails from "@/features/products/components/product-item/product-price";
import useFilteredProductPrices from "@/features/products/hooks/filters/use-filtered-product-prices";
import useProductFilters from "@/features/products/hooks/filters/use-product-filters";
import ProductQuickActions from "@/features/products/components/product-quick-actions";
import ProductSummary from "@/components/custom/product/product-summary";
import { Banner } from "@/components/custom/common/feedback/banner";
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
  const t = useTranslations("products");
  const {
    selectedLocations,
    selectedSourceCities,
    allowedChains,
    locationsReady,
    locationsError,
  } = useProductFilters({ seedPreferred: false });
  const { data: product, isLoading: productLoading } = useProductOrNearby(ean);
  const {
    items,
    isLoading: pricesLoading,
    error: pricesError,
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
  const priceError = locationsError || pricesError;

  return (
    <ProductQuickActions
      product={product}
      isLoading={isLoading}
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

          {!isLoading && priceError && (
            <Banner
              role="status"
              variant="destructiveSoft"
              icon={TriangleAlert}
              title={t("actionsSheet.pricesUnavailableTitle")}
              text={t("actionsSheet.pricesUnavailableText")}
            />
          )}

          {!isLoading && !priceError && hasPartialError && (
            <Banner
              role="status"
              variant="warningSoft"
              icon={TriangleAlert}
              title={t("actionsSheet.partialPricesTitle")}
              text={t("actionsSheet.partialPricesText")}
            />
          )}
        </>
      }
      open={open}
      onOpenChange={(next) => !next && closeModalUrl()}
    />
  );
}
