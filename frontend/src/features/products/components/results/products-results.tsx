"use client";

import { useTranslations } from "next-intl";
import { Search, SlidersHorizontal } from "lucide-react";
import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import LoadFailed from "@/components/custom/common/feedback/load-failed";
import AddPlainItemButton from "@/features/products/components/results/add-plain-item-button";
import ProductsGrid from "@/features/products/components/results/products-grid";
import ProductsListEnd from "@/features/products/components/results/products-list-end";
import ProductsStatusMessage from "@/features/products/components/results/products-status-message";
import ProductsEmptyResults from "@/features/products/components/results/products-empty-results";
import type { IProductListItem } from "@/features/products/typings/product-list-price-types";
import type { ViewMode } from "@/typings/view-mode";

interface IProductsResultsProps {
  query: string;
  isPending: boolean;
  isRefreshing: boolean;
  hasError: boolean;
  total: number;
  activeFilterCount: number;
  clearFilters: () => void;
  selectedLocations: string[];
  hasMatchesOutsideLocations: boolean;
  showAllLocations: () => void;
  visibleItems: IProductListItem[];
  viewMode: ViewMode;
}

export default function ProductsResults({
  query,
  isPending,
  isRefreshing,
  hasError,
  total,
  activeFilterCount,
  clearFilters,
  selectedLocations,
  hasMatchesOutsideLocations,
  showAllLocations,
  visibleItems,
  viewMode,
}: IProductsResultsProps) {
  const t = useTranslations("products");

  if (isPending) {
    return (
      <div className="flex items-center justify-center py-12">
        <BlockLoadingSpinner />
      </div>
    );
  }

  if (hasError) {
    return (
      <div>
        <LoadFailed />

        <div className="flex justify-center">
          <AddPlainItemButton query={query} variant="outline" />
        </div>
      </div>
    );
  }

  if (query && total === 0) {
    return (
      <ProductsEmptyResults
        query={query}
        activeFilterCount={activeFilterCount}
        clearFilters={clearFilters}
        selectedLocations={selectedLocations}
        hasMatchesOutsideLocations={hasMatchesOutsideLocations}
        showAllLocations={showAllLocations}
      />
    );
  }

  if (query) {
    return (
      <div
        aria-busy={isRefreshing}
        className="transition-opacity motion-reduce:transition-none aria-busy:opacity-60"
      >
        <ProductsGrid items={visibleItems} viewMode={viewMode} />

        <ProductsListEnd
          query={query}
          shownCount={visibleItems.length}
          total={total}
          isRefreshing={isRefreshing}
        />
      </div>
    );
  }

  if (activeFilterCount > 0) {
    return (
      <ProductsStatusMessage
        icon={
          <SlidersHorizontal className="size-12 text-gray-400 mx-auto mb-4" />
        }
        title={t("list.enterQueryTitle")}
        text={t("list.enterQueryText")}
      />
    );
  }

  return (
    <ProductsStatusMessage
      icon={<Search className="size-12 text-gray-400 mx-auto mb-4" />}
      title={t("list.startTitle")}
      text={t("list.startText")}
    />
  );
}
