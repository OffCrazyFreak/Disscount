"use client";

import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import ClearFiltersButton from "@/features/products/components/filters/clear-filters-button";
import ProductFacetSelects from "@/features/products/components/filters/product-facet-selects";
import useProductFacets from "@/features/products/hooks/filters/use-product-facets";
import type { IUseProductFiltersResult } from "@/features/products/hooks/filters/use-product-filters";

interface IProductFiltersRowProps {
  filters: IUseProductFiltersResult;
  query: string;
  /** The page already shows the full message, so the filters stay quiet */
  haveResultsFailed: boolean;
}

export default function ProductFiltersRow({
  filters,
  query,
  haveResultsFailed,
}: IProductFiltersRowProps) {
  const { facets, hasFailed } = useProductFacets(query, filters);

  return (
    <div className="w-full space-y-2">
      <div className="flex items-center gap-2">
        <ProductFacetSelects facets={facets} filters={filters} layout="row" />

        <ClearFiltersButton filters={filters} showLabel className="shrink-0" />
      </div>

      {hasFailed && !haveResultsFailed && <LoadFailedLine />}
    </div>
  );
}
