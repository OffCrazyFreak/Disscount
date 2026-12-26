import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { storeReauthCode } = await import("@/lib/auth/reauth/reauth-code");

type InternalAdapter = Parameters<typeof storeReauthCode>[0];

describe("storeReauthCode", () => {
  it("fails when the adapter did not store the code", async () => {
    const adapter = {
      deleteVerificationByIdentifier: vi.fn(async () => {}),
      createVerificationValue: vi.fn(async () => null),
    } as unknown as InternalAdapter;

    await expect(
      storeReauthCode(adapter, "secret", "user-1", "123456"),
    ).rejects.toThrow("Failed to store the code");
  });
});
