"use client";

import { usePathname, useRouter } from "@/i18n/navigation";
import { type RefObject } from "react";
import { useSearchParams } from "next/navigation";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import ClearFiltersButton from "@/features/products/components/filters/clear-filters-button";
import ProductFacetSelects from "@/features/products/components/filters/product-facet-selects";
import ProductFiltersTrigger from "@/features/products/components/filters/product-filters-trigger";
import useProductFacets from "@/features/products/hooks/filters/use-product-facets";
import useProductFilters from "@/features/products/hooks/filters/use-product-filters";
import type { ProductFilterKey } from "@/features/products/hooks/filters/use-filter-params";

/** Where these filters mean something, and so where they are always written */
const PRODUCTS_ROUTE = "/products";

interface IProductSearchFiltersProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Read at pick time, so a half-typed query survives the trip to /products */
  queryInputRef: RefObject<HTMLInputElement | null>;
}

/** Grows upward instead of stacking a second sheet, so the search stays in view with one layer. */
export default function ProductSearchFilters({
  open,
  onOpenChange,
  queryInputRef,
}: IProductSearchFiltersProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();

  const isOnProducts = pathname === PRODUCTS_ROUTE;

  // Facets describe a submitted products search, which only exists on that route.
  const query = isOnProducts ? (searchParams.get("q") ?? "") : "";

  // ProductsClient owns the seeding on that route, so this reader stays out of it.
  const filters = useProductFilters({ seedPreferred: false });
  const { facets, hasFailed } = useProductFacets(query, filters);

  // Off the route the URL holds no filters to amend, so the pick and the typed text travel together in one navigation.
  function pickAndNavigate(key: ProductFilterKey, values: string[]) {
    const params = new URLSearchParams();
    const typed = queryInputRef.current?.value.trim();

    if (typed) params.set("q", typed);
    values.forEach((value) => params.append(key, value));

    router.push(`${PRODUCTS_ROUTE}?${params.toString()}`);
  }

  const routedFilters = isOnProducts
    ? filters
    : { ...filters, setFilter: pickAndNavigate };

  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <div className="flex items-center gap-2">
        <CollapsibleTrigger asChild>
          <ProductFiltersTrigger
            count={filters.activeFilterCount}
            expanded={open}
            className="flex-1 py-0"
          />
        </CollapsibleTrigger>

        <ClearFiltersButton filters={filters} className="shrink-0" />
      </div>

      {/* The global class animates the height, so the sheet grows rather than jumps */}
      <CollapsibleContent className="CollapsibleContent my-0">
        <div className="flex flex-col gap-3 pt-3">
          <ProductFacetSelects
            facets={facets}
            filters={routedFilters}
            layout="stack"
          />

          {hasFailed && <LoadFailedLine />}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
