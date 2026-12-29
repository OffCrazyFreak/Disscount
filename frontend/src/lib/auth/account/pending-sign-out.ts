import {
  ANONYMOUS_IDENTITY,
  getCacheIdentity,
  hasExternalIdentityChange,
  setCacheIdentity,
} from "@/lib/offline/cache/cache-identity";
import { authClient } from "@/lib/auth/client";
import { sessionTargetHeaders } from "./session-target";
import {
  getPendingSignOut,
  setLastSession,
  setPendingSignOut,
} from "@/utils/browser/storage/auth";
import type { IKnownSession, IPendingSignOut } from "@/typings/local-storage";

interface ISessionLike {
  user: { id: string };
  session?: { id: string };
}

// Statuses where the server may not have ended the session, so the sign-out is sent again.
const RETRYABLE_STATUSES = new Set([408, 429]);

let finishing: Promise<void> | null = null;

/** Offline the httpOnly cookie survives; matched by session id, so a later sign-in is never undone. */
export function signOutOrDefer(leaving: IKnownSession): Promise<void> {
  setLastSession(null);
  return endSession({ ...leaving, isServerEnded: false });
}

async function confirmReplacement(pending: IPendingSignOut) {
  const { data, error } = await authClient.getSession({
    query: { disableCookieCache: true },
  });
  const current = getPendingSignOut();
  if (
    error ||
    !data?.session.id ||
    data.user.id !== pending.userId ||
    data.session.id === pending.sessionId ||
    current?.userId !== pending.userId ||
    current.sessionId !== pending.sessionId ||
    getCacheIdentity() !== ANONYMOUS_IDENTITY ||
    hasExternalIdentityChange()
  )
    return;
  setCacheIdentity(data.user.id);
  sessionIdentity(data, null);
  authClient.$store.notify("$sessionSignal");
}

/** better-auth's client throws on a network failure and returns an error for an answer. */
async function endSession(pending: IPendingSignOut | null) {
  if (!pending) return;
  setPendingSignOut(pending);
  // A remembered user alone cannot identify the session to revoke.
  if (!pending.sessionId) return;

  try {
    const { error } = await authClient.signOut({
      fetchOptions: { headers: sessionTargetHeaders(pending) },
    });
    if (error?.code === "SESSION_CHANGED") {
      await confirmReplacement(pending);
      return;
    }
    const isServerEnded =
      !error ||
      (error.status >= 400 &&
        error.status < 500 &&
        !RETRYABLE_STATUSES.has(error.status));
    const current = getPendingSignOut();
    if (
      current?.userId === pending.userId &&
      current.sessionId === pending.sessionId
    )
      setPendingSignOut({ ...pending, isServerEnded });
  } catch {
    // Stays pending for the next session read.
  }
}

/** A signed-out session counts as nobody, and is ended again if the server may still hold it. */
export function sessionIdentity(
  session: ISessionLike | null | undefined,
  sessionError: unknown,
): string | null {
  const pending = getPendingSignOut();
  if (session && pending && isSameSession(session, pending)) {
    if (!sessionError && !pending.isServerEnded) void finishPendingSignOut();
    return null;
  }

  if (sessionError) return session?.user.id ?? null;
  if (pending) setPendingSignOut(null);
  setLastSession(
    session
      ? { userId: session.user.id, sessionId: session.session?.id ?? null }
      : null,
  );
  return session?.user.id ?? null;
}

function isSameSession(session: ISessionLike, pending: IPendingSignOut) {
  return (
    session.user.id === pending.userId &&
    (pending.sessionId !== null
      ? session.session?.id === pending.sessionId
      : true)
  );
}

/** One request at a time, since every session refetch while it runs asks again. */
export function finishPendingSignOut(): Promise<void> {
  const pending = getPendingSignOut();
  if (!pending?.sessionId || pending.isServerEnded) return Promise.resolve();
  finishing ??= endSession(pending).finally(() => {
    finishing = null;
  });
  return finishing;
}
