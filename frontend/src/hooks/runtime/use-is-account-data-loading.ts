import { useIsRestoring } from "@tanstack/react-query";

import { useUser } from "@/context/user-context";

interface IAccountQuery {
  isLoading: boolean;
  isSuccess: boolean;
}

/** A remembered account's saved data shows while its session is still being checked. */
export function useIsAccountDataLoading(query: IAccountQuery): boolean {
  const { isInitializing, hasRememberedAccount, hasUnverifiedAccount } =
    useUser();
  // The session check can end before IndexedDB is read back.
  const isRestoring = useIsRestoring();
  const canShowSaved = hasRememberedAccount || hasUnverifiedAccount;
  const isAwaitingAccount =
    isInitializing && !(canShowSaved && query.isSuccess);

  return isRestoring || query.isLoading || isAwaitingAccount;
}
