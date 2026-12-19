import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { issueReauthCode } = await import("@/lib/auth/reauth/reauth-code");

type InternalAdapter = Parameters<typeof issueReauthCode>[0];

describe("issueReauthCode", () => {
  it("refuses to hand out a code the adapter did not store", async () => {
    const adapter = {
      findVerificationValue: vi.fn(async () => null),
      deleteVerificationByIdentifier: vi.fn(async () => {}),
      createVerificationValue: vi.fn(async () => null),
    } as unknown as InternalAdapter;

    await expect(issueReauthCode(adapter, "secret", "user-1")).rejects.toThrow(
      "Failed to store the code",
    );
  });
});
