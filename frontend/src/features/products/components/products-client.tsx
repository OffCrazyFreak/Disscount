"use client";

import { usePathname } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";
import { useViewMode } from "@/features/products/hooks/use-view-mode";
import useInfiniteProducts from "@/features/products/hooks/filters/use-infinite-products";
import useProductFilters from "@/features/products/hooks/filters/use-product-filters";
import ProductFiltersBar from "@/features/products/components/filters/product-filters-bar";
import ProductSortSelect from "@/features/products/components/filters/product-sort-select";
import useSortParam from "@/features/products/hooks/filters/use-sort-param";
import ProductsResults from "@/features/products/components/results/products-results";
import ProductsResultsStatus from "@/features/products/components/results/products-results-status";
import ProductsResultsTitle from "@/features/products/components/results/products-results-title";
import { Suspense } from "react";
import ProductSearchBar from "@/components/custom/search/product/product-search-bar";
import { useRecordProductSearch } from "@/components/custom/search/product/use-record-product-search";
import ProductSearchBarStandIn from "@/components/custom/search/product/product-search-bar-stand-in";
import { Banner } from "@/components/custom/common/feedback/banner";
import ScrollCue from "@/components/custom/fab/scroll-cue";
import NearbyPricesNote from "@/components/custom/offline/nearby-prices-note";

export default function ProductsClient() {
  // Read here and not on the server, because a new search on this page changes only the address.
  const query = useSearchParams().get("q") ?? "";
  const t = useTranslations("products");
  const pathname = usePathname();
  // TODO(#61): take the setter once ViewSwitcher is unparked below; the mode is read-only until then.
  const [viewMode] = useViewMode(pathname);

  const filters = useProductFilters();
  const [sort, setSort] = useSortParam();
  const {
    selectedChains,
    selectedCategories,
    selectedBrands,
    selectedLocations,
    selectedSourceCities,
    allowedChains,
    locationsReady,
    haveLocationsFailed,
    activeFilterCount,
    clearFilters,
    setFilter,
  } = filters;

  const {
    visibleItems,
    total,
    isTruncated,
    isLoading,
    isRefreshing,
    hasFailed,
    hasPartialPriceData,
    hasMatchesOutsideLocations,
    nearbyDay,
  } = useInfiniteProducts(query, {
    allowedChains,
    selectedChains,
    selectedCategories,
    selectedBrands,
    selectedLocations,
    selectedSourceCities,
    sort,
  });

  // A location filter is set but the city -> chains mapping is still loading
  const waitingForLocations = Boolean(query) && !locationsReady;
  const isPending = isLoading || waitingForLocations;
  const isSettled = !isPending && !isRefreshing;
  const hasError = hasFailed || haveLocationsFailed;
  useRecordProductSearch(query, isSettled && !hasError && total > 0);
  const showPartialPricesBanner =
    hasPartialPriceData && !isPending && !hasError;

  return (
    <div className="space-y-4">
      <Suspense
        fallback={
          <ProductSearchBarStandIn
            placeholder={t("list.searchPlaceholder")}
            allowScanning={true}
          />
        }
      >
        <ProductSearchBar
          placeholder={t("list.searchPlaceholder")}
          allowScanning={true}
        />
      </Suspense>

      <ProductFiltersBar
        filters={filters}
        query={query}
        haveResultsFailed={!isPending && hasError}
      />

      <div className="flex items-center justify-between gap-4">
        <ProductsResultsTitle
          query={query}
          isSettled={isSettled && !hasError}
          total={total}
          isTruncated={isTruncated}
        />

        {query && <ProductSortSelect sort={sort} onSortChange={setSort} />}

        {/* TODO: re-enable with personalisable list views (see view-switcher.tsx) */}
        {/* <ViewSwitcher viewMode={viewMode} setViewMode={setViewMode} /> */}
      </div>

      <ProductsResultsStatus
        query={query}
        isPending={!isSettled}
        hasError={hasError}
        total={total}
        isTruncated={isTruncated}
        noPriceLocations={hasMatchesOutsideLocations ? selectedLocations : []}
      />

      {showPartialPricesBanner && (
        <Banner
          role="status"
          aria-live="polite"
          variant="warningSoft"
          icon={TriangleAlert}
          title={t("list.partialPricesTitle")}
          text={t("list.partialPricesText")}
        />
      )}

      <NearbyPricesNote day={query ? nearbyDay : null} />

      <ProductsResults
        query={query}
        isPending={isPending}
        isRefreshing={isRefreshing}
        hasError={hasError}
        total={total}
        activeFilterCount={activeFilterCount}
        clearFilters={clearFilters}
        selectedLocations={selectedLocations}
        hasMatchesOutsideLocations={hasMatchesOutsideLocations}
        showAllLocations={() => setFilter("location", [])}
        visibleItems={visibleItems}
        viewMode={viewMode}
      />

      {/* Without a query the landing links already peek above the fold, and the cue would sit on them. */}
      {query && <ScrollCue />}
    </div>
  );
}
