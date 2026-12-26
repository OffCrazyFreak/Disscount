import * as Sentry from "@sentry/nextjs";
import { pwnedPassword } from "hibp";
import { describe, expect, it, vi } from "vitest";

import {
  assertPasswordAcceptable,
  checkBreached,
} from "@/lib/auth/password/breached-password";

vi.mock("server-only", () => ({}));
vi.mock("@sentry/nextjs", () => ({ captureMessage: vi.fn() }));
vi.mock("hibp", () => ({ pwnedPassword: vi.fn() }));

const breachCount = vi.mocked(pwnedPassword);

describe("checkBreached", () => {
  it("sends the NFKC form with padding, so a fullwidth copy is the same password", async () => {
    breachCount.mockResolvedValue(3);

    // Fullwidth "Ｐａｓｓ" normalises to "Pass".
    expect(await checkBreached("Ｐａｓｓword123", 1500)).toBe("breached");
    expect(breachCount).toHaveBeenCalledWith(
      "Password123",
      expect.objectContaining({ addPadding: true, timeoutMs: 1500 }),
    );
  });

  it("passes a password no breach lists", async () => {
    breachCount.mockResolvedValue(0);

    expect(await checkBreached("correct horse battery", 1500)).toBe("ok");
  });

  it("fails open on an outage and reports the error name, never the password", async () => {
    breachCount.mockRejectedValue(new TypeError("fetch failed: hunter2"));

    expect(await checkBreached("hunter2hunter2", 1500)).toBe("unknown");
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      "Pwned Passwords check skipped: TypeError",
      "warning",
    );
  });
});

describe("assertPasswordAcceptable", () => {
  it("refuses a short password before asking the breach list", async () => {
    await expect(assertPasswordAcceptable("short")).rejects.toMatchObject({
      body: { code: "PASSWORD_LENGTH_INVALID" },
    });
    expect(breachCount).not.toHaveBeenCalled();
  });

  it("refuses a breached password", async () => {
    breachCount.mockResolvedValue(12);

    await expect(
      assertPasswordAcceptable("password1234"),
    ).rejects.toMatchObject({ body: { code: "PASSWORD_BREACHED" } });
  });

  it("accepts a password while the breach list is unreachable", async () => {
    breachCount.mockRejectedValue(new Error("timeout"));

    await expect(
      assertPasswordAcceptable("a long enough password"),
    ).resolves.toBeUndefined();
  });
});
