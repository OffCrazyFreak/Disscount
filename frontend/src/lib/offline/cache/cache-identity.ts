/** Per identity because shared lists hold others' data; in localStorage as the key is picked at boot. */
export const IDENTITY_STORAGE_KEY = "pingai-cache-identity";
export const ANONYMOUS_IDENTITY = "anon";

let currentIdentity: string | null = null;
let lastStoredIdentity: string | null = null;
const listeners = new Set<() => void>();

function readStoredIdentity(): string {
  if (typeof window === "undefined") return ANONYMOUS_IDENTITY;

  try {
    return (
      window.localStorage.getItem(IDENTITY_STORAGE_KEY) ?? ANONYMOUS_IDENTITY
    );
  } catch {
    // Private mode or blocked storage: everyone shares the anonymous bucket.
    return ANONYMOUS_IDENTITY;
  }
}

export function getCacheIdentity(): string {
  currentIdentity ??= readStoredIdentity();
  lastStoredIdentity ??= currentIdentity;
  return currentIdentity;
}

export function persistedCacheIdentity(): string | null {
  return getCacheIdentity() === ANONYMOUS_IDENTITY ? null : getCacheIdentity();
}

/** The stored form of an account id, so callers can name an identity that is not current. */
export function toCacheIdentity(userId: string | null): string {
  return userId ?? ANONYMOUS_IDENTITY;
}

/** For useSyncExternalStore, so screens reading the identity follow a sign-out. */
export function subscribeToCacheIdentity(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function publishIdentity(userId: string | null) {
  currentIdentity = userId ?? ANONYMOUS_IDENTITY;
  for (const listener of listeners) listener();
}

export function hasExternalIdentityChange() {
  const stored = readStoredIdentity();
  return stored !== lastStoredIdentity && stored !== currentIdentity;
}

export function forgetTabIdentity() {
  publishIdentity(null);
}

export function setCacheIdentity(userId: string | null): void {
  publishIdentity(userId);

  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(IDENTITY_STORAGE_KEY, getCacheIdentity());
    lastStoredIdentity = currentIdentity;
  } catch {
    lastStoredIdentity = readStoredIdentity();
  }
}

/** Explicit for the purge, which must clear the leaving account, whichever is current after it awaits. */
export function scopedCacheKey(baseKey: string, identity?: string): string {
  return `${baseKey}:${identity ?? getCacheIdentity()}`;
}
