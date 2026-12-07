import { afterEach, describe, expect, it, vi } from "vitest";

import { checkSessionFor } from "@/lib/offline/list-queue/session-check";

const lookup = vi.hoisted(() => ({ answer: undefined as unknown }));

vi.mock("@/lib/auth/client", () => ({
  authClient: {
    getSession: async () => {
      if (lookup.answer === "hang") return new Promise(() => {});
      if (lookup.answer instanceof Error) throw lookup.answer;
      return lookup.answer;
    },
  },
}));

describe("checkSessionFor", () => {
  afterEach(() => vi.useRealTimers());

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
  });
});
