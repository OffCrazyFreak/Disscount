import { describe, expect, it } from "vitest";

import { shouldPersistQuery } from "@/lib/offline/cache/cached-query-keys";

describe("basket plans cache", () => {
  it("never writes a plan to the offline cache, as it reveals where the shopper is", () => {
    expect(shouldPersistQuery(["basketPlans", { lat: 45.813 }])).toBe(false);
  });
});
