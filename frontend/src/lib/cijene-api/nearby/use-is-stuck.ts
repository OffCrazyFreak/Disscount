import { useEffect, useState } from "react";
import type { FetchStatus } from "@tanstack/react-query";

import { httpStatus } from "@/lib/offline/writes/failure-policy";
import { isNetworkFailure } from "@/lib/offline/writes/is-network-failure";

// In a shop the phone often counts as connected while nothing gets through.
const SLOW_AFTER_MS = 2_000;

export interface IOnlineRead {
  fetchStatus: FetchStatus;
  error: unknown;
}

// Too many requests at once, or a server that is down, help the shopper no more than no signal.
function isUnavailable(error: unknown): boolean {
  const status = httpStatus(error);

  return (
    isNetworkFailure(error) ||
    (status !== undefined && (status === 429 || status >= 500))
  );
}

export function isBlockedRead(read: IOnlineRead): boolean {
  return read.fetchStatus === "paused" || isUnavailable(read.error);
}

/** Whether any read waits for a connection, failed for lack of one or of a server, or takes too long. */
export function useIsStuck(reads: IOnlineRead[]): boolean {
  const isFetching = reads.some((read) => read.fetchStatus === "fetching");
  const isBlocked = reads.some(isBlockedRead);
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
