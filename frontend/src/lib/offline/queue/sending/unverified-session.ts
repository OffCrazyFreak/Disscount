import {
  getCacheIdentity,
  IDENTITY_STORAGE_KEY,
} from "@/lib/offline/cache/cache-identity";
import { getPendingSignOut } from "@/utils/browser/storage/auth";

export function isCurrentQueueOwner(identity: string) {
  if (getCacheIdentity() !== identity) return false;
  try {
    const active = localStorage.getItem(IDENTITY_STORAGE_KEY);
    return (
      (!active || active === identity) &&
      getPendingSignOut()?.userId !== identity
    );
  } catch {
    // When storage is blocked only the current tab can use the queue.
    return true;
  }
}

let isUnverified = false;

/** Set while the session lookup runs or has failed, so nothing is sent on a cookie nobody has checked. */
export function setUnverifiedSession(next: boolean) {
  isUnverified = next;
}

export function isUnverifiedSession() {
  return isUnverified;
}
