import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { tables, fake } = vi.hoisted(() => ({
  tables: {
    user: [],
    session: [],
    account: [],
    verification: [],
    rateLimit: [],
  } as Record<string, Record<string, unknown>[]>,
  fake: {
    cancelled: vi.fn(async (): Promise<object | undefined> => undefined),
    endOldAccess: vi.fn(async () => {}),
    hasSocial: vi.fn(async () => false),
    isForeign: vi.fn(async () => false),
  },
}));

vi.mock("better-auth/adapters/drizzle", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory");
  return { drizzleAdapter: () => memoryAdapter(tables) };
});
vi.mock("@/lib/auth/email/pending-email-change", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  cancelledEmailChange: fake.cancelled,
  endOldEmailAccess: fake.endOldAccess,
}));
vi.mock("@/lib/auth/email/callbacks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hasLinkedSocialAccount: fake.hasSocial,
}));
vi.mock("@/lib/auth/account/foreign-identity", () => ({
  isForeignIdentity: fake.isForeign,
}));
vi.mock("@/lib/security-events/record-security-event", () => ({
  recordSecurityEvent: vi.fn(async () => {}),
}));
vi.mock("@/lib/email", () => ({
  emailService: { sendEmailChanged: vi.fn(async () => {}) },
}));

vi.stubEnv("DATABASE_URL", "postgres://test:test@localhost:5432/test");
vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-that-is-at-least-32-characters");
vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "google-id");
vi.stubEnv("GOOGLE_CLIENT_SECRET", "google-secret");
vi.stubEnv("FACEBOOK_CLIENT_ID", "facebook-id");
vi.stubEnv("FACEBOOK_CLIENT_SECRET", "facebook-secret");
vi.stubEnv("RESEND_API_KEY", "re_test");
vi.stubEnv("EMAIL_FROM", "test@example.com");

const { createEmailVerificationToken } = await import("better-auth/api");
const { auth } = await import("@/lib/auth");

async function openNewAddressLink() {
  const { secret } = await auth.$context;
  const token = await createEmailVerificationToken(
    secret,
    "old@example.com",
    "new@example.com",
    3600,
    { requestType: "change-email-verification", userId: "user-1" },
  );

  return auth.handler(
    new Request(
      `http://localhost:3000/api/auth/verify-email?token=${token}&callbackURL=/`,
    ),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  tables.user = [
    { id: "user-1", email: "old@example.com", emailVerified: true, name: "A" },
  ];
});

describe("the new address's link, opened signed out", () => {
  it("changes the email and ends the old address's access", async () => {
    await openNewAddressLink();

    expect(tables.user[0].email).toBe("new@example.com");
    expect(fake.endOldAccess).toHaveBeenCalledWith("user-1", undefined);
  });

  it("changes nothing once the change was cancelled", async () => {
    fake.cancelled.mockResolvedValueOnce({
      context: { query: { token: "cancelled", callbackURL: "/" } },
    });

    const response = await openNewAddressLink();

    expect(response.headers.get("location")).toContain("error=INVALID_TOKEN");
    expect(tables.user[0].email).toBe("old@example.com");
  });

  it("changes nothing while a social account is linked", async () => {
    fake.hasSocial.mockResolvedValueOnce(true);

    await openNewAddressLink();

    expect(fake.hasSocial).toHaveBeenCalledWith("user-1");
    expect(tables.user[0].email).toBe("old@example.com");
  });
});

describe("linking a social account", () => {
  it("is refused when it belongs to another address", async () => {
    fake.isForeign.mockResolvedValueOnce(true);
    const { internalAdapter } = await auth.$context;

    await expect(
      internalAdapter.createAccount({
        userId: "user-1",
        providerId: "google",
        accountId: "google-user-1",
      }),
    ).resolves.toBeNull();
    expect(tables.account).toHaveLength(0);
  });
});
