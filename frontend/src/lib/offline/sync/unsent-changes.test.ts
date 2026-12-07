import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import {
  countUnsentChanges,
  whenCardWritesLand,
} from "@/lib/offline/sync/unsent-changes";
import { OFFLINE_MUTATION_KEYS } from "@/lib/offline/writes/offline-mutation-keys";

vi.mock("@/lib/offline/card-photos/card-photo-outbox", () => ({
  countQueuedCardPhotos: async () => 2,
}));
vi.mock("@/lib/offline/list-queue/queue-state", () => ({
  refreshQueuedChanges: async () => undefined,
  getQueuedChanges: () => [{}],
}));

describe("countUnsentChanges", () => {
  it("counts waiting card photos with the list queue", async () => {
    expect(await countUnsentChanges(new QueryClient())).toBe(3);
  });

  it("counts a card write still in flight, which sign-out would also delete", async () => {
    const queryClient = new QueryClient();
    void queryClient
      .getMutationCache()
      .build(queryClient, {
        mutationKey: OFFLINE_MUTATION_KEYS.digitalCardSave,
        mutationFn: () => new Promise(() => undefined),
      })
      .execute(undefined);

    expect(await countUnsentChanges(queryClient)).toBe(4);
  });

  it("waits for a card write on its way before the recount", async () => {
    const queryClient = new QueryClient();
    let finish: (() => void) | undefined;
    const saving = queryClient
      .getMutationCache()
      .build(queryClient, {
        mutationKey: OFFLINE_MUTATION_KEYS.digitalCardSave,
        mutationFn: () => new Promise<void>((resolve) => (finish = resolve)),
      })
      .execute(undefined);
    await vi.waitFor(() => expect(finish).toBeDefined());
    let landed = false;

    const waiting = whenCardWritesLand(queryClient).then(() => (landed = true));
    await Promise.resolve();
    expect(landed).toBe(false);

    finish?.();
    await saving;
    await waiting;
    expect(landed).toBe(true);
  });
});
