"use client";

import { useMemo } from "react";
import cijeneService from "@/lib/cijene-api";
import { useAllLocations } from "@/lib/cijene-api/hooks";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import { getChainLabel } from "@/utils/format/labels";
import { compareHr } from "@/utils/format/strings";
import type { ISidebarFilterOption } from "@/components/custom/sidebar/sidebar-filter-menu";

function byLabel(a: ISidebarFilterOption, b: ISidebarFilterOption): number {
  return compareHr(a.label, b.label);
}

export function useSidebarFilterOptions() {
  const statsQuery = cijeneService.useGetChainStats();
  const { data: chainStats } = statsQuery;
  const { data: locations, hasFailed: haveCitiesFailed } = useAllLocations();

  const chains = useMemo<ISidebarFilterOption[]>(
    () =>
      (chainStats?.chain_stats ?? [])
        .map((chain) => ({
          value: chain.chain_code,
          label: getChainLabel(chain.chain_code),
          count: chain.store_count,
        }))
        .sort(byLabel),
    [chainStats],
  );

  const cities = useMemo<ISidebarFilterOption[]>(
    () =>
      (locations ?? [])
        .map((location) => ({
          value: location.name,
          label: location.name,
          count: location.storeCount,
        }))
        .sort(byLabel),
    [locations],
  );

  return {
    chains,
    cities,
    haveChainsFailed: hasLoadFailed(statsQuery),
    haveCitiesFailed,
  };
}
