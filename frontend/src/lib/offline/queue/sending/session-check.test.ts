import { afterEach, describe, expect, it, vi } from "vitest";

import { checkSessionFor } from "@/lib/offline/queue/sending/session-check";

const pending = vi.hoisted(() => vi.fn());
vi.mock("@/utils/browser/storage/auth", () => ({ getPendingSignOut: pending }));

const lookup = vi.hoisted(() => ({
  answer: undefined as unknown,
  signal: undefined as AbortSignal | undefined,
}));

vi.mock("@/lib/auth/client", () => ({
  authClient: {
    getSession: async (options?: {
      fetchOptions?: { signal?: AbortSignal };
    }) => {
      lookup.signal = options?.fetchOptions?.signal;
      if (lookup.answer === "hang") return new Promise(() => {});
      if (lookup.answer instanceof Error) throw lookup.answer;
      return lookup.answer;
    },
  },
}));

describe("checkSessionFor", () => {
  afterEach(() => vi.useRealTimers());

  it("blocks replay when a sibling signs out before or during the session read", async () => {
    lookup.answer = { data: { user: { id: "user-a" } }, error: null };
    pending.mockReturnValueOnce({ userId: "user-a" });
    expect(await checkSessionFor("user-a")).toBe("other");
    pending.mockReturnValueOnce(null).mockReturnValueOnce({ userId: "user-a" });
    expect(await checkSessionFor("user-a")).toBe("other");
  });

  it("knows the account the queue belongs to", async () => {
    lookup.answer = { data: { user: { id: "user-a" } }, error: null };
    expect(await checkSessionFor("user-a")).toBe("same");
  });

  it("treats no session, or another account's, as not this account", async () => {
    lookup.answer = { data: null, error: null };
    expect(await checkSessionFor("user-a")).toBe("other");

    lookup.answer = { data: { user: { id: "user-b" } }, error: null };
    expect(await checkSessionFor("user-a")).toBe("other");
  });

  it("cannot tell when the lookup fails", async () => {
    lookup.answer = { data: null, error: { status: 0 } };
    expect(await checkSessionFor("user-a")).toBe("unreachable");

    lookup.answer = new TypeError("Failed to fetch");
    expect(await checkSessionFor("user-a")).toBe("unreachable");
  });

  it("gives up on a lookup that never answers", async () => {
    vi.useFakeTimers();
    lookup.answer = "hang";

    const check = checkSessionFor("user-a");
    await vi.advanceTimersByTimeAsync(6_000);

    expect(await check).toBe("unreachable");
    // The stalled request itself is cancelled, so retries do not stack them up.
    expect(lookup.signal?.aborted).toBe(true);
  });
});
