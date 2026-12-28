"use client";

import { usePathname, useRouter } from "@/i18n/navigation";
import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { useUser } from "@/context/user-context";
import { FILTER_KEYS } from "@/features/products/hooks/filters/use-filter-params";

/** A URL with any filter is deliberate, so it is left alone; seeds once, so a cleared filter sticks. */
export default function useSeedPreferredFilters(enabled = true): void {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const { accountUser, hasRememberedAccount } = useUser();
  const hasSeeded = useRef(false);

  useEffect(() => {
    // Seeds once, so it waits for the first check to confirm whose pins these are.
    if (!enabled || hasSeeded.current || !accountUser || hasRememberedAccount)
      return;

    hasSeeded.current = true;

    if (FILTER_KEYS.some((key) => searchParams.has(key))) return;

    const pinnedChains = (accountUser.pinnedStores ?? [])
      .map((store) => store.storeApiId)
      .filter(Boolean);
    const pinnedPlaces = (accountUser.pinnedPlaces ?? [])
      .map((place) => place.placeName)
      .filter(Boolean);

    if (pinnedChains.length === 0 && pinnedPlaces.length === 0) return;

    const params = new URLSearchParams(searchParams.toString());

    pinnedChains.forEach((chain) => params.append("chain", chain));
    pinnedPlaces.forEach((place) => params.append("location", place));

    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }, [
    enabled,
    accountUser,
    hasRememberedAccount,
    searchParams,
    pathname,
    router,
  ]);
}
