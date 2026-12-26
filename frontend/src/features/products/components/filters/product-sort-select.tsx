"use client";

import { useTranslations } from "next-intl";

import LabeledSelect from "@/components/custom/common/controls/labeled-select";
import type { ProductSort } from "@/lib/cijene-api/schemas";

interface IProductSortSelectProps {
  sort: ProductSort;
  onSortChange: (sort: ProductSort) => void;
}

export default function ProductSortSelect({
  sort,
  onSortChange,
}: IProductSortSelectProps) {
  const t = useTranslations("products.sort");

  const options = [
    { value: "best", label: t("best") },
    { value: "price_asc", label: t("priceAsc") },
    { value: "price_desc", label: t("priceDesc") },
    { value: "unit_price", label: t("unitPrice") },
    { value: "name", label: t("name") },
  ] as const;

  return (
    <LabeledSelect
      label={t("label")}
      value={sort}
      onValueChange={onSortChange}
      options={options}
    />
  );
}
