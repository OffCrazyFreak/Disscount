import { useEffect, useState } from "react";
import type { FetchStatus } from "@tanstack/react-query";

import { isNetworkFailure } from "@/lib/offline/writes/is-network-failure";

// In a shop the phone often counts as connected while nothing gets through.
const SLOW_AFTER_MS = 4_000;

export interface IOnlineRead {
  fetchStatus: FetchStatus;
  error: unknown;
}

/** Whether any of the reads waits for a connection, failed for lack of one, or has been on its way too long. */
export function useIsStuck(reads: IOnlineRead[]): boolean {
  const isFetching = reads.some((read) => read.fetchStatus === "fetching");
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    if (!isFetching) return;

    const timer = setTimeout(() => setIsSlow(true), SLOW_AFTER_MS);

    return () => {
      clearTimeout(timer);
      setIsSlow(false);
    };
  }, [isFetching]);

  return (
    isSlow ||
    reads.some(
      (read) => read.fetchStatus === "paused" || isNetworkFailure(read.error),
    )
  );
}
