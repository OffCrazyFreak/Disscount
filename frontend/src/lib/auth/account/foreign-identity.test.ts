import type { GenericEndpointContext } from "better-auth";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { isForeignIdentity } =
  await import("@/lib/auth/account/foreign-identity");

const ctx = {
  context: {
    internalAdapter: {
      findUserById: async () => ({ email: "now@example.com" }),
    },
  },
} as unknown as GenericEndpointContext;

function googleAccount(email: string) {
  const payload = Buffer.from(JSON.stringify({ email })).toString("base64url");

  return {
    userId: "user-1",
    providerId: "google",
    idToken: `header.${payload}.signature`,
  };
}

describe("isForeignIdentity", () => {
  it("refuses a Google login of the address the account had before", async () => {
    expect(await isForeignIdentity(googleAccount("old@example.com"), ctx)).toBe(
      true,
    );
  });

  it("accepts the account's own address in any letter case", async () => {
    expect(await isForeignIdentity(googleAccount("Now@example.com"), ctx)).toBe(
      false,
    );
  });
});
