import { useUser } from "@/context/user-context";
import { useBellQuery } from "@/lib/api/notifications/hooks";

/** The price drops the person has not looked at yet, the same number on the bell and on Praćenje. */
export function useNewPriceDrops() {
  const { isAuthenticated } = useUser();
  const bell = useBellQuery({ enabled: isAuthenticated });
  const newIds = (bell.data?.priceDrops ?? [])
    .filter((drop) => drop.isNew)
    .map((drop) => drop.id);

  return {
    newIds,
    count: newIds.length,
    /** Answered, with no refetch in flight or waiting for a connection. */
    isSettled: isAuthenticated && bell.isSuccess && bell.fetchStatus === "idle",
  };
}
