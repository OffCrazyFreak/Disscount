import { useQueryClient } from "@tanstack/react-query";

import { httpStatus } from "@/lib/offline/writes/failure-policy";

/** One failure is rarely alone, so trying again repeats every failed load on the screen. */
export function useRetryFailedLoads() {
  const queryClient = useQueryClient();

  return function retryFailedLoads() {
    void queryClient.refetchQueries({
      type: "active",
      // A 404 is an answer, so asking again could only lose it.
      predicate: ({ state }) =>
        state.status === "error" && httpStatus(state.error) !== 404,
    });
  };
}
