import { useIsRestoring } from "@tanstack/react-query";

import { useUser } from "@/context/user-context";

interface IAccountQuery {
  data: unknown;
  isError: boolean;
  isFetching: boolean;
  isPaused: boolean;
  refetch: () => Promise<unknown>;
}

/** Nothing loaded and nothing saved, so an empty state would falsely claim the account has no data. */
export function useFailedAccountData(query: IAccountQuery) {
  // A session check that failed leaves the account unverified, and its data is then never asked for.
  const { hasUnverifiedAccount, recheckAccount } = useUser();
  const isRestoring = useIsRestoring();

  const hasFailed =
    !isRestoring &&
    !query.isFetching &&
    query.data === undefined &&
    (query.isError || query.isPaused || hasUnverifiedAccount);

  function retry() {
    if (hasUnverifiedAccount) void recheckAccount();
    void query.refetch();
  }

  return { hasFailed, retry };
}
