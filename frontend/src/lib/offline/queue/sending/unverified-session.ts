let isUnverified = false;

/** Set while the session lookup fails, so nothing is sent on a cookie nobody has checked. */
export function setUnverifiedSession(next: boolean) {
  isUnverified = next;
}

export function isUnverifiedSession() {
  return isUnverified;
}
