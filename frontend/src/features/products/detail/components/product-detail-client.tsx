"use client";

import { useIsRestoring } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import ProductInfoDisplay from "@/features/products/components/info/product-info-display";
import PriceHistory from "@/features/products/detail/components/price-history/price-history-base";
import ProductNotOffered from "@/features/products/detail/components/product-not-offered";
import ProductChainsSection from "@/features/products/detail/components/product-chains-section";
import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import LoadFailed from "@/components/custom/common/feedback/load-failed";
import NearbyPricesNote from "@/components/custom/offline/nearby-prices-note";
import SectionTabs from "@/components/custom/common/display/section-tabs";
import { useProductDetail } from "@/features/products/detail/hooks/use-product-detail";

interface IProductDetailClientProps {
  ean: string;
  /** The Zagreb calendar date the server rendered on. */
  today: string;
}

export default function ProductDetailClient({
  ean,
  today,
}: IProductDetailClientProps) {
  const t = useTranslations("productDetail");
  const tCommon = useTranslations("common");
  const tSections = useTranslations("common.sectionNav");
  const detail = useProductDetail(ean);
  const { product, productLoading, productOffline, hasProductFailed } = detail;
  // Restoring queries report idle and the server always restores; a seeded product renders at once.
  const isRestoring = useIsRestoring();

  if (!product && (productLoading || isRestoring)) {
    return (
      <div className="grid place-items-center">
        <BlockLoadingSpinner />
      </div>
    );
  }

  if (!product && productOffline) {
    const notSaved = tCommon("offline.notSaved");

    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <p role="status" className="max-w-md text-center text-gray-600">
          {notSaved}
        </p>
      </div>
    );
  }

  if (!product && hasProductFailed) return <LoadFailed />;

  // A failed background refetch keeps the cached product on screen.
  if (!product) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <h2 className="text-xl font-semibold text-foreground mb-2">
            {t("notFound.title")}
          </h2>

          <p className="text-gray-600">{t("notFound.description")}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section>
        <ProductInfoDisplay
          product={product}
          note={
            <NearbyPricesNote day={detail.nearbyPricesFrom} className="mt-2" />
          }
        />
      </section>

      {product.chains.length === 0 ? (
        <ProductNotOffered product={product} />
      ) : (
        <SectionTabs
          label={t("sectionNav.label")}
          tabs={[
            {
              id: "stores",
              label: tSections("stores"),
              shortLabel: tSections("storesShort"),
              count: detail.sortedChains.length,
              content: (
                <ProductChainsSection
                  product={product}
                  detail={detail}
                  today={today}
                />
              ),
            },
            {
              id: "price-history",
              label: tSections("priceHistory"),
              shortLabel: tSections("priceHistoryShort"),
              content: <PriceHistory key={product.ean} product={product} />,
            },
          ]}
        />
      )}
    </div>
  );
}
