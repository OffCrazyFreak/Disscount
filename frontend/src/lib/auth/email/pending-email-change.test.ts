import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import type { GenericEndpointContext } from "better-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const fake = vi.hoisted(() => ({
  isLive: vi.fn(async () => true),
  deleted: vi.fn(async (_condition: unknown) => {}),
}));

vi.mock("@/lib/auth/email/email-link-marker", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isEmailChangeLive: fake.isLive,
}));
vi.mock("@/db", () => ({
  db: {
    transaction: (run: (tx: unknown) => unknown) =>
      run({ delete: () => ({ where: fake.deleted }) }),
  },
}));

const { cancelledEmailChange, endOldEmailAccess, openedEmailChange } =
  await import("@/lib/auth/email/pending-email-change");

const CLAIMS = {
  email: "old@example.com",
  updateTo: "new@example.com",
  userId: "user-1",
  requestType: "change-email-verification",
};

function opening(claims: object, path = "/verify-email") {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");

  return {
    path,
    query: { token: `header.${payload}.signature`, callbackURL: "/" },
  } as unknown as GenericEndpointContext;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("openedEmailChange", () => {
  it("names the account even when the link is opened signed out", () => {
    expect(openedEmailChange(opening(CLAIMS))?.userId).toBe("user-1");
  });

  it("ignores a sign-up link, another path and an unreadable token", () => {
    const signUp = { email: "new@example.com" };
    const unreadable = {
      path: "/verify-email",
      query: { token: "x" },
    } as unknown as GenericEndpointContext;

    expect(openedEmailChange(opening(signUp))).toBeNull();
    expect(openedEmailChange(opening(CLAIMS, "/reset-password"))).toBeNull();
    expect(openedEmailChange(unreadable)).toBeNull();
  });
});

describe("cancelledEmailChange", () => {
  it("lets a live link through", async () => {
    expect(await cancelledEmailChange(opening(CLAIMS))).toBeUndefined();
  });

  it("checks the confirmation link too, which would mint a new link", async () => {
    fake.isLive.mockResolvedValueOnce(false);
    const confirmation = {
      ...CLAIMS,
      requestType: "change-email-confirmation",
    };

    expect(await cancelledEmailChange(opening(confirmation))).toBeDefined();
  });

  it("turns a cancelled link into an invalid token and keeps its landing page", async () => {
    fake.isLive.mockResolvedValueOnce(false);

    expect(await cancelledEmailChange(opening(CLAIMS))).toEqual({
      context: { query: { token: "cancelled", callbackURL: "/" } },
    });
  });
});

describe("endOldEmailAccess", () => {
  it("cancels open links and signs out every device but this one", async () => {
    await endOldEmailAccess("user-1", "session-1");

    const params = fake.deleted.mock.calls.map(
      ([condition]) => new PgDialect().sqlToQuery(condition as SQL).params,
    );
    expect(params).toEqual([
      ["change-email:user-1:%"],
      [
        "reset-email:user-1",
        "breach-recovery:user-1",
        "reset-password:%",
        "user-1",
      ],
      ["user-1", "session-1"],
    ]);
  });
});
