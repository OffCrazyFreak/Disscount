"use client";

import { useSyncExternalStore } from "react";

import SearchBarSkeleton from "@/components/custom/search/search-bar-skeleton";
import ProductsClient from "@/features/products/components/products-client";

/** The service worker serves this one page for every search it cannot load, so the words come from the address. */
export default function SavedSearchShell() {
  // The stored page was rendered without the address's words, so they may only show after hydration.
  const isHydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  return isHydrated ? <ProductsClient /> : <SearchBarSkeleton />;
}
