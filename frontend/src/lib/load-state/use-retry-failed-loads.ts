import { useQueryClient } from "@tanstack/react-query";

/** One failure is rarely alone, so trying again repeats every failed load on the screen. */
export function useRetryFailedLoads() {
  const queryClient = useQueryClient();

  return function retryFailedLoads() {
    void queryClient.refetchQueries({
      type: "active",
      predicate: ({ state }) => state.status === "error",
    });
  };
}
