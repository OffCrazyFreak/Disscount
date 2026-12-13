import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { describeQueuedChange } from "@/components/custom/offline/describe-queued-change";

const LIST_ID = "list-1";

describe("describeQueuedChange", () => {
  it("names a list change by what it did", () => {
    const queryClient = new QueryClient();
    const action = (data: { title: string; aisleOrder?: string[] }) =>
      describeQueuedChange(queryClient, {
        kind: "listPut",
        listId: LIST_ID,
        data,
      }).action;

    expect(action({ title: "Vikend" })).toBe("listRenamed");
    expect(action({ title: "Vikend", aisleOrder: ["frozen"] })).toBe(
      "listReordered",
    );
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
