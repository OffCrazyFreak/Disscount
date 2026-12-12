import axios from "axios";
import { queryOptions, useQuery } from "@tanstack/react-query";

import {
  CompactStoreHoursResponse,
  compactStoreHoursResponse,
} from "@/lib/api/schemas";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { decodeStoreHours } from "@/lib/store-hours/compact-store-hours";

async function getStoreHours(): Promise<CompactStoreHoursResponse> {
  const response = await axios.get("/api/cijene/store-hours");

  return compactStoreHoursResponse.parse(response.data);
}

// Under the "cijene" root so the hours persist offline; the status function turns them unconfirmed once two weeks old.
export function storeHoursQueryOptions() {
  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.storeHours,
    queryFn: getStoreHours,
  });
}

export function useStoreHours({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    ...storeHoursQueryOptions(),
    enabled,
    // The cache keeps the compact form because the persister rewrites the whole cache as JSON on every save.
    select: decodeStoreHours,
    // A complete set is kept for a day (owner decision 2026-12-07); anything else is asked again.
    staleTime: ({ state }) => (state.data?.complete ? 24 * 60 * 60 * 1000 : 0),
  });
}
