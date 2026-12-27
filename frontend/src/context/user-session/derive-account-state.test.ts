import { describe, expect, it } from "vitest";

import { deriveAccountState } from "@/context/user-session/derive-account-state";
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
