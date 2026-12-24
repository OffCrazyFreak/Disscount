import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { state, scope } = vi.hoisted(() => ({
  state: { accounts: [] as { id: string; locale: string | null }[] },
  scope: {
    addEventProcessor: vi.fn(),
    setUser: vi.fn(),
    setTag: vi.fn(),
    captureMessage: vi.fn(),
  },
}));
vi.mock("@sentry/nextjs", () => ({
  withScope: (work: (given: typeof scope) => void) => work(scope),
}));
vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({ limit: async () => state.accounts }),
      }),
    }),
  },
}));
const switchWeeklyEmail = vi.fn(async () => true);
vi.mock("@/lib/weekly-email/switch-by-link", () => ({ switchWeeklyEmail }));

const { stopMailTo } = await import("@/lib/weekly-email/stop-mail-to");

beforeEach(() => {
  state.accounts = [{ id: "ana", locale: "sl" }];
  vi.clearAllMocks();
});

describe("stopMailTo", () => {
  it("turns the weekly email off and tells the owner, without the address", async () => {
    await stopMailTo("Ana@Example.com", "complaint");

    expect(switchWeeklyEmail).toHaveBeenCalledWith("ana", {
      isOn: false,
      reason: "BOUNCE",
      locale: "sl",
    });
    expect(scope.captureMessage).toHaveBeenCalledOnce();
    const [cleanUp] = scope.addEventProcessor.mock.calls[0];
    expect(cleanUp({ request: { data: "ana@example.com" } }).request).toBe(
      undefined,
    );
  });

  it("ignores an address no account uses", async () => {
    state.accounts = [];
    await stopMailTo("stranger@example.com", "bounce");

    expect(switchWeeklyEmail).not.toHaveBeenCalled();
    expect(scope.captureMessage).not.toHaveBeenCalled();
  });
});
