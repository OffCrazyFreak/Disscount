"use client";

import { useQuery } from "@tanstack/react-query";

import { useOnceInBrowser } from "@/features/map/hooks/canvas/use-once-in-browser";
import {
  type IIpLocation,
  ipLocationNow,
  ipLocationOfThisVisit,
  isVisitFromWorker,
} from "@/features/map/utils/view/ip-location";

/** Never in the HTML, because Cloudflare hands the same page to every visitor. */
export function useIpLocation(): IIpLocation | null {
  const opened = useOnceInBrowser(ipLocationOfThisVisit, null);
  // A page the service worker stored may carry the place of an earlier day, or none.
  const mayBeOld = useOnceInBrowser(isVisitFromWorker, false);

  const { data: current } = useQuery({
    queryKey: ["ip-location"],
    queryFn: ({ signal }) => ipLocationNow(signal),
    enabled: mayBeOld,
    // Asked again each time the map opens, while the last answer shows meanwhile.
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  });

  // Abroad the map keeps the last Croatian place.
  return current ?? opened;
}
