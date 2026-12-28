import { useLocale, useTranslations } from "next-intl";
import { isFromPhone } from "@/lib/cijene-api/nearby/nearby-shapes";
import { formatDate } from "@/utils/format/strings";
import PriceStack from "@/components/custom/price/price-stack";
import {
  formatPackSize,
  packUnitLabel,
} from "@/features/products/utils/pack-size";
import { formatPrice } from "@/utils/price/price";
import { getDisplayPrices } from "@/features/products/utils/prices/product-display-prices";
import { ProductResponse } from "@/lib/cijene-api/schemas";
import type { IProductListPrice } from "@/features/products/typings/product-list-price-types";
import ProductPriceScopeInfo from "@/features/products/components/product-item/product-price-scope-info";
import PriceRangeSpans from "@/features/products/components/product-item/price-range-spans";

interface IProductUnitPriceDetailsProps {
  product: ProductResponse;
  /** List-only override. Omit outside a filtered product card. */
  price?: IProductListPrice | null;
}

export default function ProductUnitPriceDetails({
  product,
  price,
}: IProductUnitPriceDetailsProps) {
  const t = useTranslations("products");
  const locale = useLocale();
  const days =
    price !== undefined
      ? (price?.savedDays ?? [])
      : isFromPhone(product)
        ? product.chains.map((chain) => chain.price_date).sort()
        : [];
  const first = days[0];
  const last = days.at(-1);
  const unitLabel = (unit: "kg" | "l" | "kom" | "m") => t(`units.${unit}`);
  const { minPrice, maxPrice, minPricePerUnit, maxPricePerUnit } =
    getDisplayPrices(product, price);

  const hasUnitPrices =
    minPricePerUnit !== undefined &&
    maxPricePerUnit !== undefined &&
    !!product.unit;

  function perUnit(value: number) {
    return t("productInfo.perUnit", {
      price: formatPrice(value, locale),
      unit: packUnitLabel(product.unit ?? "", unitLabel),
    });
  }

  return (
    <>
      <PriceStack
        primaryClassName="max-sm:flex-col"
        primary={
          <>
            {product.quantity && product.unit && (
              <span className="flex items-center gap-2">
                {formatPackSize(
                  product.quantity,
                  product.unit,
                  locale,
                  unitLabel,
                )}
                <span className="text-gray-700 hidden sm:inline">~</span>
              </span>
            )}

            {minPrice != null && maxPrice != null ? (
              // Grouped so the icon cannot drop to its own line where the tier stacks.
              <span className="flex items-center gap-2">
                {/* Tighter than the group's gap, since the dash already spaces the two figures. */}
                <span className="flex items-center gap-1 font-bold">
                  <PriceRangeSpans
                    low={formatPrice(minPrice, locale)}
                    high={formatPrice(maxPrice, locale)}
                    isSingle={minPrice === maxPrice}
                  />
                </span>

                {/* One figure is not a range, so there is no scope to explain. */}
                {price && minPrice !== maxPrice && (
                  <ProductPriceScopeInfo scope={price.scope} />
                )}
              </span>
            ) : (
              <span className="text-gray-500">{t("productPrice.unknown")}</span>
            )}
          </>
        }
        secondary={
          hasUnitPrices && (
            <PriceRangeSpans
              low={perUnit(minPricePerUnit)}
              high={perUnit(maxPricePerUnit)}
              isSingle={minPricePerUnit === maxPricePerUnit}
            />
          )
        }
      />
      {first && last && (
        <p className="text-xs text-muted-foreground text-center text-wrap max-w-32 mx-auto">
          {first === last
            ? formatDate(first, locale)
            : t("savedPriceDates", {
                first: formatDate(first, locale),
                last: formatDate(last, locale),
              })}
        </p>
      )}
    </>
  );
}
