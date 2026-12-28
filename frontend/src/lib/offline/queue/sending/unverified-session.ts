import {
  getCacheIdentity,
  hasExternalIdentityChange,
} from "@/lib/offline/cache/cache-identity";
import { getPendingSignOut } from "@/utils/browser/storage/auth";

export function isCurrentQueueOwner(identity: string) {
  return (
    getCacheIdentity() === identity &&
    !hasExternalIdentityChange() &&
    getPendingSignOut()?.userId !== identity
  );
}

let isUnverified = false;

/** Set while the session lookup runs or has failed, so nothing is sent on a cookie nobody has checked. */
export function setUnverifiedSession(next: boolean) {
  isUnverified = next;
}

export function isUnverifiedSession() {
  return isUnverified;
}
