import { type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";

import { ProductResponse } from "@/lib/cijene-api/schemas";
import {
  getAveragePrice,
  getMinPrice,
  getMaxPrice,
  getMinPricePerUnit,
  getMaxPricePerUnit,
  getAveragePricePerUnit,
} from "@/features/products/utils/product-utils";
import {
  formatPackSize,
  packUnitLabel,
} from "@/features/products/utils/pack-size";
import { formatPrice } from "@/utils/price/price";
import ProductInfoPriceValue from "@/features/products/components/info/product-info-price-value";

export interface IProductInfoField {
  label: string;
  value: ReactNode;
}

interface IProductInfoFields {
  brand: IProductInfoField;
  barcode: IProductInfoField;
  /** Prices only make sense against a quantity, so the three come and go together. */
  quantity: IProductInfoField | null;
  prices: IProductInfoField | null;
  unitPrices: IProductInfoField | null;
}

export function useProductInfoFields(
  product: ProductResponse,
): IProductInfoFields {
  const t = useTranslations("products");
  const locale = useLocale();

  const hasQuantity = Boolean(product.quantity && product.unit);
  const unitLabel = (unit: "kg" | "l" | "kom" | "m") => t(`units.${unit}`);

  function perUnit(price: number) {
    return t("productInfo.perUnit", {
      price: formatPrice(price, locale),
      unit: packUnitLabel(product.unit ?? "", unitLabel),
    });
  }

  return {
    brand: {
      label: t("productInfo.brand"),
      value: product.brand ? (
        <span lang="hr">{product.brand}</span>
      ) : (
        t("productInfo.unknown")
      ),
    },
    barcode: {
      label: t("productInfo.barcode"),
      value: product.ean || t("productInfo.unknown"),
    },
    quantity: hasQuantity
      ? {
          label: t("productInfo.quantity"),
          value: formatPackSize(
            product.quantity ?? "",
            product.unit ?? "",
            locale,
            unitLabel,
          ),
        }
      : null,
    prices:
      product.chains.length > 0
        ? {
            label: t("productInfo.prices"),
            value: (
              <ProductInfoPriceValue
                min={getMinPrice(product)}
                max={getMaxPrice(product)}
                average={getAveragePrice(product)}
                format={(price) => formatPrice(price, locale)}
              />
            ),
          }
        : null,
    unitPrices:
      product.chains.length > 0 && hasQuantity
        ? {
            label: t("productInfo.unitPrices"),
            value: (
              <ProductInfoPriceValue
                min={getMinPricePerUnit(product)}
                max={getMaxPricePerUnit(product)}
                average={getAveragePricePerUnit(product)}
                format={perUnit}
              />
            ),
          }
        : null,
  };
}
