import { describe, expect, it, vi } from "vitest";

import { countUnsentChanges } from "@/lib/offline/sync/unsent-changes";

vi.mock("@/lib/offline/card-photos/card-photo-outbox", () => ({
  countQueuedCardPhotos: async () => 2,
}));
vi.mock("@/lib/offline/queue/queue-state", () => ({
  refreshQueuedChanges: async () => undefined,
  getQueuedChanges: () => [{}],
}));

describe("countUnsentChanges", () => {
  it("counts waiting card photos with the queued changes", async () => {
    expect(await countUnsentChanges()).toBe(3);
  });
});
