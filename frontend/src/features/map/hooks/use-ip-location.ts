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
    staleTime: Infinity,
    retry: false,
  });

  return current === undefined ? opened : current;
}
