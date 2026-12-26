"use client";

import { useEffect } from "react";

import { mapRecentSearches } from "@/utils/browser/storage/recent-searches";

// Search runs as you type, so only a query left alone this long is one the user meant, not a half-typed word.
const SETTLE_MS = 2_000;

export function useRecentSearches(query: string, hasResults: boolean) {
  const recent = mapRecentSearches.useSearches();

  useEffect(() => {
    if (!query.trim() || !hasResults) return;

    return mapRecentSearches.addAfter(query, SETTLE_MS);
  }, [query, hasResults]);

  return { recent, clear: mapRecentSearches.clear };
}
