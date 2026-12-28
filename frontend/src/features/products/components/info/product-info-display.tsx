import { useRouter } from "@/i18n/navigation";
import { type ReactNode } from "react";
import { useTranslations } from "next-intl";

import { ProductResponse } from "@/lib/cijene-api/schemas";
import { getMostFrequentCategory } from "@/features/products/utils/product-utils";
import ProductActionButtons from "@/features/products/components/info/product-action-buttons";
import ProductInfoTable from "@/features/products/components/info/product-info-table";
import ProductOverview from "@/features/products/components/info/product-overview";
import ProductPhotoGallery from "@/features/products/components/product-photos/product-photo-gallery";
import ProductThumbnail from "@/components/custom/product-photos/product-thumbnail";
import { Button } from "@/components/ui/button";
import { ChevronLeft } from "lucide-react";

interface IProductInfoDisplayProps {
  product: ProductResponse;
  enableActionButtons?: boolean;
  // Rendered on the right of the name row (e.g. a remove button inside modals).
  action?: ReactNode;
  /** Right under the name, for what holds for every price below */
  note?: ReactNode;
}

export default function ProductInfoDisplay({
  product,
  enableActionButtons = true,
  action,
  note,
}: IProductInfoDisplayProps) {
  const t = useTranslations("products");
  const router = useRouter();

  function handleBackClick() {
    if (window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  }

  const category = getMostFrequentCategory(product);
  const displayName = product.name || t("productInfo.unknown");
  // The standalone page is the product's own, so its name is the page heading; a modal sits under another page's.
  const Heading = enableActionButtons ? "h1" : "h3";

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center justify-between gap-4">
          <div className="flex-1 flex items-center gap-4">
            {/* Back button only on the standalone product page, not inside modals */}
            {enableActionButtons && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("productInfo.back")}
                onClick={handleBackClick}
              >
                <ChevronLeft aria-hidden="true" />
              </Button>
            )}

            {/* Inside modals the full gallery would crowd the form, so a thumbnail stands in. */}
            {!enableActionButtons && (
              <ProductThumbnail
                ean={product.ean}
                className="hidden size-16 sm:flex"
              />
            )}

            <div className="text-pretty">
              <Heading
                lang={product.name ? "hr" : undefined}
                className="font-bold"
              >
                {product.name || t("productInfo.unknown")}
              </Heading>
              {category && (
                <p lang="hr" className="text-sm text-gray-500">
                  {category}
                </p>
              )}
            </div>
          </div>

          {enableActionButtons ? (
            <ProductActionButtons product={product} />
          ) : (
            action
          )}
        </div>

        {note}
      </div>

      {enableActionButtons ? (
        <ProductOverview
          product={product}
          photo={(className) => (
            <ProductPhotoGallery
              ean={product.ean}
              productName={displayName}
              className={className}
            />
          )}
        />
      ) : (
        <ProductInfoTable product={product} />
      )}
    </div>
  );
}
