import type { FetchStatus } from "@tanstack/react-query";

import { UserDto } from "@/lib/api/types";
import {
  isProfileOfAnotherAccount,
  mergeSessionUser,
} from "@/context/user-session/merge-session-user";
import { isUnverifiedAccount } from "@/context/user-session/sync-cache-identity";
import { ANONYMOUS_IDENTITY } from "@/lib/offline/cache/cache-identity";

interface IAccountInputs {
  session:
    | { user?: { id: string; name?: string | null; email?: string | null } }
    | null
    | undefined;
  sessionPending: boolean;
  sessionError: unknown;
  /** The last finished lookup failed for a saved account. */
  wasUnverified?: boolean;
  /** The account the last resolved session names; undefined until the first one resolves. */
  sessionAccount: string | null | undefined;
  cacheIdentity: string;
  /** The account the profile query is enabled for. */
  accountId: string | null;
  profile: UserDto | undefined;
  hasProfileFailed: boolean;
  /** The server answered that this account gets no profile, so its saved data stays hidden too. */
  isProfileRefused?: boolean;
  profileFetchStatus: FetchStatus;
  /** The tab is back from Google or Facebook, with its session not read yet. */
  isSignInReturnExpected?: boolean;
}

/** Before the session is read, or offline, the saved copy gives pinned stores, name and avatar; logout clears it. */
function savedProfileOf(
  isSavedAccountShown: boolean,
  profile: UserDto | undefined,
  cacheIdentity: string,
): UserDto | null {
  // The previous account's entry can outlive a switch until the purge's reset lands.
  return isSavedAccountShown && profile?.id === cacheIdentity ? profile : null;
}

/** Which profile the tab may show, and whether one is still on its way. */
function profileVisibility({
  session,
  sessionAccount,
  accountId,
  profile,
  hasProfileFailed,
  isProfileRefused,
  profileFetchStatus,
}: IAccountInputs) {
  // Withheld, with the flags reading as loading and never as signed out.
  const isSwitchingAccount =
    sessionAccount !== null &&
    !hasProfileFailed &&
    isProfileOfAnotherAccount(profile ?? null, session?.user);

  // An error keeps the last data, and a refused account must not show it.
  const isOwnProfile =
    !isSwitchingAccount && !hasProfileFailed && profile?.id === accountId;
  const user = mergeSessionUser(
    isOwnProfile ? (profile ?? null) : null,
    session?.user,
  );

  // Offline the query pauses, and the saved copy stands in rather than a load that never ends.
  const isAwaitingProfile =
    accountId !== null &&
    !user &&
    !hasProfileFailed &&
    profileFetchStatus !== "paused";

  // The session names the account, so a profile that did not load is no sign-out.
  const isProfileMissing =
    accountId !== null &&
    !user &&
    !isSwitchingAccount &&
    !isAwaitingProfile &&
    !isProfileRefused;

  return { isSwitchingAccount, user, isAwaitingProfile, isProfileMissing };
}

/** What the device expects before the first session check ends; the check then corrects it. */
function expectedAccount({
  session,
  sessionPending,
  sessionAccount,
  cacheIdentity,
  isSignInReturnExpected,
}: IAccountInputs) {
  const isUnresolved = sessionPending || sessionAccount === undefined;
  const isDeviceAnonymous = cacheIdentity === ANONYMOUS_IDENTITY;
  const isOtherAccount = !!session?.user && session.user.id !== cacheIdentity;

  return {
    isUnresolved,
    isRemembered: isUnresolved && !isDeviceAnonymous && !isOtherAccount,
    isExpectedSignedOut:
      isUnresolved &&
      isDeviceAnonymous &&
      !session?.user &&
      !isSignInReturnExpected,
  };
}

export function deriveAccountState(inputs: IAccountInputs) {
  const { sessionPending, sessionError, cacheIdentity, profile } = inputs;
  const { isSwitchingAccount, user, isAwaitingProfile, isProfileMissing } =
    profileVisibility(inputs);

  const { isUnresolved, isRemembered, isExpectedSignedOut } =
    expectedAccount(inputs);

  const isInitializing =
    isUnresolved || isSwitchingAccount || isAwaitingProfile;

  const hasUnverifiedAccount =
    isUnverifiedAccount(!!user, sessionPending, sessionError, cacheIdentity) ||
    isProfileMissing ||
    (!!inputs.wasUnverified &&
      !user &&
      !inputs.isProfileRefused &&
      cacheIdentity !== ANONYMOUS_IDENTITY &&
      // Still trying, or back as the same account with its profile a render behind.
      (sessionPending || inputs.session?.user?.id === cacheIdentity));

  // Offline, a repeated check stays unverified, so what was opened then stays open.
  const hasRememberedAccount = isRemembered && !hasUnverifiedAccount;

  const canShowAccountData =
    !!user ||
    hasUnverifiedAccount ||
    hasRememberedAccount ||
    isSwitchingAccount;

  return {
    user,
    isInitializing,
    isSignedOut:
      isExpectedSignedOut || (!isInitializing && !canShowAccountData),
    isAuthenticated: !!user || isSwitchingAccount,
    hasUnverifiedAccount,
    hasRememberedAccount,
    canShowAccountData,
    accountUser:
      user ??
      savedProfileOf(
        hasUnverifiedAccount || hasRememberedAccount,
        profile,
        cacheIdentity,
      ),
  };
}
