import { beforeEach, describe, expect, it } from "vitest";

import {
  clearAccountExpectation,
  EXPECTED_ACCOUNT_SCRIPT,
  expectSignInReturn,
  isSignInReturnExpected,
} from "@/lib/auth/account/expected-account";
import { setCacheIdentity } from "@/lib/offline/cache/cache-identity";

function isMarkedAfterLoad() {
  document.documentElement.removeAttribute("data-expects-account");
  new Function(EXPECTED_ACCOUNT_SCRIPT)();

  return document.documentElement.hasAttribute("data-expects-account");
}

describe("the script that runs before the first paint", () => {
  beforeEach(() => clearAccountExpectation());

  it("marks a device that remembers an account, until it signs out", () => {
    expect(isMarkedAfterLoad()).toBe(false);

    setCacheIdentity("user-a");
    expect(isMarkedAfterLoad()).toBe(true);

    setCacheIdentity(null);
    expect(isMarkedAfterLoad()).toBe(false);
  });

  it("marks the page load that comes back from Google, and only that one", () => {
    expectSignInReturn();
    expect(isMarkedAfterLoad()).toBe(true);
    expect(isSignInReturnExpected()).toBe(true);

    clearAccountExpectation();
    expect(document.documentElement).not.toHaveAttribute(
      "data-expects-account",
    );
    expect(isMarkedAfterLoad()).toBe(false);
  });
});
