import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  bulkPinnedPlaceRequestSchema,
  bulkPinnedStoreRequestSchema,
} from "@/lib/api/schemas/user/preferences";

// regression 0fd394187: no form reads these request schemas, so they carry no custom Croatian copy.
const defaultMessage = z.string().min(1).safeParse("").error?.issues[0].message;

describe("pinned preference request schemas", () => {
  it("rejects an empty store with no custom copy, only zod's default message", () => {
    const result = bulkPinnedStoreRequestSchema.safeParse({
      stores: [{ storeApiId: "", storeName: "" }],
    });

    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      defaultMessage,
      defaultMessage,
    ]);
  });

  it("rejects an empty place with no custom copy, only zod's default message", () => {
    const result = bulkPinnedPlaceRequestSchema.safeParse({
      places: [{ placeApiId: "", placeName: "" }],
    });

    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      defaultMessage,
      defaultMessage,
    ]);
  });
});
