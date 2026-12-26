import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { shouldPersistMutation } from "@/lib/offline/queue/migrate-card-mutations";

function waitingMutation(mutationKey: string[]) {
  const queryClient = new QueryClient();
  const mutation = queryClient
    .getMutationCache()
    .build<unknown, Error, unknown, unknown>(queryClient, {
      mutationKey,
      networkMode: "online",
      mutationFn: () => new Promise(() => undefined),
    });
  void mutation.execute({ id: "card" }).catch(() => undefined);
  return mutation;
}

describe("the saved cache", () => {
  it("keeps a card write from an older version until it moves into the queue", () => {
    expect(
      shouldPersistMutation(waitingMutation(["digitalCards", "save"])),
    ).toBe(true);
  });

  it("never keeps any other write, since changes wait in the offline queue", () => {
    expect(shouldPersistMutation(waitingMutation(["settings", "save"]))).toBe(
      false,
    );
  });
});
