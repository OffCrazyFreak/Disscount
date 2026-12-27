import { useUser } from "@/context/user-context";
import { digitalCardService } from "@/lib/api";
import { useHasAccountDataFailed } from "@/hooks/runtime/use-has-account-data-failed";
import { useIsAccountDataLoading } from "@/hooks/runtime/use-is-account-data-loading";
import { useIsNotSavedOffline } from "@/hooks/runtime/use-is-not-saved-offline";

export function useWalletCards() {
  const { isAuthenticated, canShowAccountData, isInitializing } = useUser();
  // Offline the session check fails, yet the till needs these cards; a disabled query still returns them.
  const query = digitalCardService.useGetMyDigitalCards({
    enabled: isAuthenticated,
  });
  const isLoading = useIsAccountDataLoading(query);
  const hasFailed = useHasAccountDataFailed(query);
  const isNotSavedOffline = useIsNotSavedOffline(query.isSuccess);

  return {
    cards: query.data ?? [],
    // It opens a card once per visit, so it waits for the checked account and its cards.
    canAutoOpen:
      canShowAccountData &&
      !isInitializing &&
      !isLoading &&
      query.data !== undefined,
    hasFailed,
    retry: () => void query.refetch(),
    isNotSavedOffline,
    isLoading,
  };
}
