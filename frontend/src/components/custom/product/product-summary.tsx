"use client";

import { useTranslations } from "next-intl";

import MediaRow from "@/components/custom/common/display/media-row";
import ProductThumbnail from "@/components/custom/product-photos/product-thumbnail";
import { Skeleton } from "@/components/ui/skeleton";
import ProductInfo from "@/components/custom/product/product-info";
import ProductSummaryAside, {
  type IProductSummaryAsideProps,
} from "@/components/custom/product/product-summary-aside";
import { cn } from "@/lib/utils";

interface IProductSummaryProps extends IProductSummaryAsideProps {
  name: string | null;
  brand?: string | null;
  category: string | null;
  quantity?: string | null;
  /** When set, the row shows the product's photo, or the placeholder without one. */
  ean?: string;
  isLoading?: boolean;
  /** When set, the product name carries the card's link. */
  href?: string;
  onNavigate?: (viaKeyboard: boolean) => boolean | void;
  /** Moves the prices and actions under the photo on a narrow card, for an aside too wide to leave the name room. */
  wrapsAside?: boolean;
  className?: string;
}

/** The container is a wrapper rather than the row, since an element cannot answer a query it establishes itself. */
export default function ProductSummary({
  name,
  brand,
  category,
  quantity,
  ean,
  isLoading = false,
  href,
  onNavigate,
  wrapsAside = false,
  className,
  ...aside
}: IProductSummaryProps) {
  const t = useTranslations("products");
  const displayName = name && quantity ? `${name} (${quantity})` : name;

  return (
    <div className="@container">
      <MediaRow
        // Even padding, so the photo sits as far from the card's edges as from its top and bottom.
        className={cn("p-3 @md:p-4", wrapsAside && "gap-y-3", className)}
        mediaClassName="size-23 @md:size-20"
        media={
          ean !== undefined && (
            <ProductThumbnail
              ean={ean}
              // Only linking rows, because in a modal the lightbox would sit outside its focus trap.
              productName={
                href ? name || t("productInfo.unknownProduct") : undefined
              }
            />
          )
        }
      >
        <div
          className={cn(
            "min-w-0 justify-between gap-3 @md:gap-4",
            wrapsAside
              ? "contents @min-[560px]:flex @min-[560px]:items-center"
              : "flex flex-col @min-[300px]:flex-row @min-[300px]:items-center",
          )}
        >
          {isLoading ? (
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-3.5 w-32" />
            </div>
          ) : (
            <div className="flex min-w-0 flex-1 items-center">
              <ProductInfo
                name={displayName}
                brand={brand}
                category={category}
                href={href}
                onNavigate={onNavigate}
              />
            </div>
          )}

          <ProductSummaryAside
            {...aside}
            className={wrapsAside ? "col-span-full" : undefined}
          />
        </div>
      </MediaRow>
    </div>
  );
}
