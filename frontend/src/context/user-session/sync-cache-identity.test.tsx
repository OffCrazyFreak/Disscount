import { QueryClient } from "@tanstack/react-query";
import { waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { closeShownMessages } from "@/lib/push/browser-subscription";
import { syncCacheIdentity } from "@/context/user-session/sync-cache-identity";
import { setCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { deleteQueueExceptFor } from "@/lib/offline/queue/queue-store";
import { peekFormDraft, setFormDraft } from "@/utils/browser/storage/drafts";

vi.mock("@/lib/push/browser-subscription", () => ({
  closeShownMessages: vi.fn(async () => {}),
}));

// IndexedDB buckets have their own tests; this one covers the localStorage drafts.
vi.mock("@/lib/offline/cache/persister", () => ({
  removePersistedCacheFor: vi.fn(async () => {}),
}));
vi.mock("@/lib/offline/card-photos/card-photo-store", () => ({
  deleteForIdentity: vi.fn(async () => {}),
}));
vi.mock("@/lib/offline/card-photos/card-photo-outbox", () => ({
  deleteOutboxForIdentity: vi.fn(async () => {}),
}));
vi.mock("@/lib/offline/queue/queue-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/offline/queue/queue-store")>()),
  deleteQueueExceptFor: vi.fn(async () => {}),
}));
vi.mock("@/lib/api/digital-cards/last-used", () => ({
  deleteUsedQueueForIdentity: vi.fn(async () => {}),
}));

async function switchTo(
  queryClient: QueryClient,
  ref: { current: string | null },
  identity: string,
) {
  syncCacheIdentity(queryClient, ref, identity, null);
  // The purge it fires settles on its own; let it run before asserting.
  await waitFor(() => expect(ref.current).toBe(identity));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("syncCacheIdentity", () => {
  it("clears displayed alerts only after confirming a direct account switch", () => {
    const client = new QueryClient();
    const ref = { current: "account-a" };
    vi.mocked(closeShownMessages).mockClear();
    syncCacheIdentity(client, ref, "account-a", null);
    syncCacheIdentity(client, ref, "account-b", new Error("offline"));
    expect(closeShownMessages).not.toHaveBeenCalled();
    syncCacheIdentity(client, ref, "account-b", null);
    expect(closeShownMessages).toHaveBeenCalledOnce();
  });

  it("keeps unsent list changes when a session ends, and drops other accounts' on a sign-in", () => {
    const queryClient = new QueryClient();
    const ref = { current: "account-a" as string | null };

    syncCacheIdentity(queryClient, ref, null, null);
    expect(deleteQueueExceptFor).not.toHaveBeenCalled();

    syncCacheIdentity(queryClient, ref, "account-b", null);
    expect(deleteQueueExceptFor).toHaveBeenCalledWith("account-b");
  });

  it("hands a draft typed signed out to the first account that signs in, and no further", async () => {
    const queryClient = new QueryClient();
    const ref = { current: null as string | null };
    setFormDraft("contact", { message: "Bok" });

    await switchTo(queryClient, ref, "account-a");
    expect(peekFormDraft("contact")?.values).toEqual({ message: "Bok" });

    await switchTo(queryClient, ref, "account-b");
    expect(peekFormDraft("contact")).toBeNull();
    expect(localStorage.getItem("pingai_app")).not.toContain("Bok");
  });

  it("keeps a guest draft away from an account replacing another", async () => {
    const queryClient = new QueryClient();
    setCacheIdentity("account-a");
    const ref = { current: "account-a" as string | null };
    localStorage.setItem(
      "pingai_app",
      JSON.stringify({
        formDrafts: {
          contact: {
            savedAt: Date.now(),
            owner: "anon",
            values: { message: "Bok" },
          },
        },
      }),
    );

    await switchTo(queryClient, ref, "account-b");

    expect(peekFormDraft("contact")).toBeNull();
  });
});
