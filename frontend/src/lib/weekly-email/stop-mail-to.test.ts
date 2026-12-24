import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { state, scope } = vi.hoisted(() => ({
  state: {
    accounts: [] as { id: string; locale: string | null }[],
    asked: undefined as { sql: string; params: unknown[] } | undefined,
  },
  scope: {
    setUser: vi.fn(),
    setTag: vi.fn(),
    captureMessage: vi.fn(),
  },
}));
vi.mock("@/lib/sentry/with-private-request", () => ({
  withPrivateRequest: (work: (given: typeof scope) => void) => work(scope),
}));
vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: (condition: SQL) => {
          state.asked = new PgDialect().sqlToQuery(condition);
          return { limit: async () => state.accounts };
        },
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
    expect(state.asked?.sql).toContain("lower(");
    expect(state.asked?.params).toEqual(["ana@example.com"]);
    expect(scope.captureMessage).toHaveBeenCalledOnce();
  });

  it("ignores an address no account uses", async () => {
    state.accounts = [];
    await stopMailTo("stranger@example.com", "bounce");

    expect(switchWeeklyEmail).not.toHaveBeenCalled();
    expect(scope.captureMessage).not.toHaveBeenCalled();
  });
});
