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
  const isBlocked = reads.some(
    (read) => read.fetchStatus === "paused" || isNetworkFailure(read.error),
  );
  const [wasStuck, setWasStuck] = useState(false);

  // Kept through the next try, which clears the error, so the prices do not vanish until it answers.
  if (isBlocked && !wasStuck) setWasStuck(true);
  if (!isBlocked && !isFetching && wasStuck) setWasStuck(false);

  useEffect(() => {
    if (!isFetching) return;

    const timer = setTimeout(() => setWasStuck(true), SLOW_AFTER_MS);

    return () => clearTimeout(timer);
  }, [isFetching]);

  return isBlocked || (isFetching && wasStuck);
}
