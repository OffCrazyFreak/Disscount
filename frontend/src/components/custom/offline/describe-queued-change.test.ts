import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { describeQueuedChange } from "@/components/custom/offline/describe-queued-change";
import type { ShoppingListPatchRequest } from "@/lib/api/types";

const LIST_ID = "list-1";

describe("describeQueuedChange", () => {
  it("names a list change by what it did", () => {
    const queryClient = new QueryClient();
    const patched = (data: ShoppingListPatchRequest) =>
      describeQueuedChange(queryClient, {
        kind: "listPatch",
        listId: LIST_ID,
        data,
      }).action;

    expect(patched({ title: "Vikend" })).toBe("listRenamed");
    expect(patched({ aisleOrder: ["frozen"] })).toBe("listReordered");
    expect(patched({ linkAccess: "VIEW" })).toBe("listShared");
    expect(
      describeQueuedChange(queryClient, {
        kind: "listPut",
        listId: LIST_ID,
        data: { title: "Novi" },
        isNew: true,
      }).action,
    ).toBe("listCreated");
  });
});
