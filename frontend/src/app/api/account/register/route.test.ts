import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  signUpEmail: vi.fn(async () => ({})),
  requestPasswordReset: vi.fn(async () => ({})),
  limitByIp: vi.fn(async (): Promise<number | null> => null),
}));

vi.mock("@/lib/rate-limit/limit-by-ip", () => ({ limitByIp: mocks.limitByIp }));

vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      signUpEmail: mocks.signUpEmail,
      requestPasswordReset: mocks.requestPasswordReset,
    },
  },
}));

vi.mock("@/lib/auth/password/password-rejection", () => ({
  rejectUnacceptablePassword: async () => null,
}));

// Every lookup finds an account, so a route that branches on existence would take that branch.
vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({ limit: async () => [{ id: "user-1" }] }),
      }),
    }),
  },
}));

vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");

const { POST } = await import("@/app/api/account/register/route");

function register(email: string) {
  return POST(
    new Request("http://localhost/api/account/register", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Disscount-Client": "web",
      },
      body: JSON.stringify({
        email,
        password: "correct horse battery",
        locale: "en",
      }),
    }),
  );
}

describe("POST /api/account/register", () => {
  // A form on another site can send text/plain without a preflight, but never our header.
  it("refuses a cross-site text/plain post before signing anyone up", async () => {
    const response = await POST(
      new Request("http://localhost/api/account/register", {
        method: "POST",
        headers: {
          "Content-Type": "text/plain",
          Origin: "https://evil.example",
          "Sec-Fetch-Site": "cross-site",
        },
        body: JSON.stringify({
          email: "victim@example.com",
          password: "correct horse battery",
          locale: "en",
        }),
      }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "csrf_rejected" });
    expect(mocks.signUpEmail).not.toHaveBeenCalled();
  });

  it("signs up a registered address too, so its owner is mailed by better-auth, not a reset request", async () => {
    const response = await register("Person@Example.com");

    expect(await response.json()).toEqual({ status: true });
    expect(mocks.signUpEmail).toHaveBeenCalledWith({
      body: expect.objectContaining({
        email: "person@example.com",
        locale: "en",
        callbackURL: "/en?modal=email-verified",
      }),
    });
    expect(mocks.requestPasswordReset).not.toHaveBeenCalled();
  });

  it("refuses an address past its sign-up limit before signing anyone up", async () => {
    mocks.limitByIp.mockResolvedValueOnce(42);

    const response = await register("person@example.com");

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("42");
    expect(mocks.limitByIp).toHaveBeenCalledWith(
      expect.any(Request),
      "/api/account/register",
      { windowSeconds: 900, max: 10 },
    );
    expect(mocks.signUpEmail).not.toHaveBeenCalled();
  });

  it("answers the same when better-auth fails", async () => {
    mocks.signUpEmail.mockRejectedValueOnce(new Error("db down"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});

    const response = await register("person@example.com");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: true });
  });
});
