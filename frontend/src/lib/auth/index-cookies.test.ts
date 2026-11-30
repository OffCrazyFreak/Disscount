import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("hibp", () => ({ pwnedPassword: vi.fn() }));

// Module load requires these; pg's Pool only connects on the first query, so none runs.
vi.stubEnv("DATABASE_URL", "postgres://test:test@localhost:5432/test");
vi.stubEnv("BETTER_AUTH_URL", "https://disscount.me");
vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-that-is-at-least-32-characters");
vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "google-id");
vi.stubEnv("GOOGLE_CLIENT_SECRET", "google-secret");
vi.stubEnv("FACEBOOK_CLIENT_ID", "facebook-id");
vi.stubEnv("FACEBOOK_CLIENT_SECRET", "facebook-secret");
vi.stubEnv("RESEND_API_KEY", "re_test");
vi.stubEnv("EMAIL_FROM", "test@example.com");

const { auth } = await import("@/lib/auth");

describe("the app's auth config on https", () => {
  it("names the session cookie with the __Host- prefix", async () => {
    const { authCookies } = await auth.$context;

    expect(authCookies.sessionToken.name).toBe(
      "__Host-better-auth.session_token",
    );
  });
});
