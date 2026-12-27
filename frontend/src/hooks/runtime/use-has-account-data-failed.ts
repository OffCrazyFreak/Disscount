import { useIsRestoring } from "@tanstack/react-query";

import { useUser } from "@/context/user-context";

interface IAccountQuery {
  data: unknown;
  isError: boolean;
  isFetching: boolean;
  /** The connection dropped, so the request waits for it. */
  isPaused: boolean;
}

/** Nothing loaded and nothing saved, so an empty state would falsely claim the account has no data. */
export function useHasAccountDataFailed({
  data,
  isError,
  isFetching,
  isPaused,
}: IAccountQuery): boolean {
  // A session check that failed leaves the account unverified, and its data is then never asked for.
  const { hasUnverifiedAccount } = useUser();
  const isRestoring = useIsRestoring();

  return (
    !isRestoring &&
    !isFetching &&
    data === undefined &&
    (isError || isPaused || hasUnverifiedAccount)
  );
}
