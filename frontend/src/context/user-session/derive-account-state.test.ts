import { describe, expect, it } from "vitest";

import { deriveAccountState } from "@/context/user-session/derive-account-state";
import { ANONYMOUS_IDENTITY } from "@/lib/offline/cache/cache-identity";
import type { UserDto } from "@/lib/api/types";
import { storedUser } from "@/test/fixtures/stored-user";

function offlineWith(
  profileId: string,
  cacheIdentity: string,
  recheck?: { wasUnverified: boolean },
) {
  return deriveAccountState({
    session: null,
    sessionPending: !!recheck,
    sessionError: recheck ? null : new Error("offline"),
    wasUnverified: recheck?.wasUnverified,
    sessionAccount: null,
    cacheIdentity,
    accountId: null,
    profile: { ...storedUser, id: profileId } as UserDto,
    hasProfileFailed: false,
    profileFetchStatus: "idle",
  });
}

describe("deriveAccountState offline", () => {
  it("shows the saved profile of the account the device belongs to", () => {
    expect(offlineWith("user-b", "user-b").accountUser?.id).toBe("user-b");
  });

  it("never shows a saved profile of another account", () => {
    const state = offlineWith("user-a", "user-b");

    expect(state.hasUnverifiedAccount).toBe(true);
    expect(state.accountUser).toBeNull();
  });

  it("stays unverified while a failed lookup is tried again", () => {
    const state = offlineWith("user-b", "user-b", { wasUnverified: true });

    expect(state.hasUnverifiedAccount).toBe(true);
    expect(state.accountUser?.id).toBe("user-b");
  });

  it("is not unverified on the first lookup", () => {
    const state = offlineWith("user-b", "user-b", { wasUnverified: false });

    expect(state.hasUnverifiedAccount).toBe(false);
  });
});

function firstCheck(
  cacheIdentity: string,
  overrides: Partial<Parameters<typeof deriveAccountState>[0]> = {},
) {
  return deriveAccountState({
    session: null,
    sessionPending: true,
    sessionError: null,
    sessionAccount: undefined,
    cacheIdentity,
    accountId: null,
    profile: { ...storedUser, id: "user-a" } as UserDto,
    hasProfileFailed: false,
    profileFetchStatus: "idle",
    ...overrides,
  });
}

describe("deriveAccountState during the first session check", () => {
  it("shows the remembered account's saved data without calling it signed in or unverified", () => {
    const state = firstCheck("user-a");

    expect(state.canShowAccountData).toBe(true);
    expect(state.accountUser?.id).toBe("user-a");
    expect(state.isAuthenticated).toBe(false);
    expect(state.hasUnverifiedAccount).toBe(false);
    expect(state.isSignedOut).toBe(false);
  });

  it("never shows a saved profile of another account", () => {
    expect(firstCheck("user-b").accountUser).toBeNull();
  });

  it("stops showing saved data when the session names another account", () => {
    const state = firstCheck("user-a", {
      session: { user: { id: "user-b" } },
      sessionPending: false,
      profile: undefined,
    });

    expect(state.hasRememberedAccount).toBe(false);
    expect(state.canShowAccountData).toBe(false);
    expect(state.isSignedOut).toBe(false);
  });

  it("opens signed out on a device that remembers nobody", () => {
    const state = firstCheck(ANONYMOUS_IDENTITY, { profile: undefined });

    expect(state.isSignedOut).toBe(true);
    expect(state.canShowAccountData).toBe(false);
  });

  it("keeps loading, not signed out, on the way back from Google", () => {
    const state = firstCheck(ANONYMOUS_IDENTITY, {
      profile: undefined,
      isSignInReturnExpected: true,
    });

    expect(state.isSignedOut).toBe(false);
    expect(state.isInitializing).toBe(true);
  });

  it("corrects itself to signed out once the check finds no session", () => {
    const state = firstCheck(ANONYMOUS_IDENTITY, {
      sessionPending: false,
      sessionAccount: null,
      profile: undefined,
    });

    expect(state.isSignedOut).toBe(true);
    expect(state.isInitializing).toBe(false);
  });
});
