import { describe, expect, it } from "vitest";

import {
  isPasswordPolicyCode,
  PASSWORD_BREACHED,
  PASSWORD_LENGTH_INVALID,
  passwordLengthError,
  passwordSchema,
} from "@/lib/auth/password/password-policy";

describe("passwordLengthError", () => {
  it("accepts 12 to 128 characters", () => {
    expect(passwordLengthError("a".repeat(11))).toBe(
      "auth.validation.passwordTooShort",
    );
    expect(passwordLengthError("a".repeat(12))).toBeNull();
    expect(passwordLengthError("a".repeat(128))).toBeNull();
    expect(passwordLengthError("a".repeat(129))).toBe(
      "auth.validation.passwordTooLong",
    );
  });

  it("counts an emoji as one character, not two UTF-16 units", () => {
    expect(passwordLengthError("🔑".repeat(11))).toBe(
      "auth.validation.passwordTooShort",
    );
  });

  it("counts the NFKC form the hash sees, so a ligature is two characters", () => {
    // "ﬁ" (U+FB01) is one code point that NFKC turns into "fi".
    expect(passwordLengthError("ﬁ".repeat(6))).toBeNull();
  });
});

describe("passwordSchema", () => {
  it("carries the length message key as the issue", () => {
    const result = passwordSchema.safeParse("short");

    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      "auth.validation.passwordTooShort",
    ]);
  });
});

describe("isPasswordPolicyCode", () => {
  it("knows only the two policy codes", () => {
    expect(isPasswordPolicyCode(PASSWORD_BREACHED)).toBe(true);
    expect(isPasswordPolicyCode(PASSWORD_LENGTH_INVALID)).toBe(true);
    expect(isPasswordPolicyCode("INVALID_PASSWORD")).toBe(false);
    expect(isPasswordPolicyCode(undefined)).toBe(false);
  });
});
