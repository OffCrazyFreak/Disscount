// Leaves the URL because Replay records it unscrubbed, and a language switch remounts the modal.
const TOKEN_KEY = "pingai-reset-token";

// Storage can be full or blocked; the URL token must still work from memory then.
function stored<T>(action: () => T): T | null {
  try {
    return action();
  } catch {
    return null;
  }
}

export function storeResetToken(token: string): boolean {
  return (
    stored(() => {
      sessionStorage.setItem(TOKEN_KEY, token);
      return true;
    }) ?? false
  );
}

export function readStoredResetToken(): string | null {
  return stored(() => sessionStorage.getItem(TOKEN_KEY));
}

export function clearStoredResetToken() {
  stored(() => sessionStorage.removeItem(TOKEN_KEY));
}

export function removeTokenFromUrl() {
  const params = new URLSearchParams(window.location.search);
  if (!params.has("token")) return;

  params.delete("token");
  const query = params.toString().replace(/%2F/g, "/");
  const url = window.location.pathname + (query ? `?${query}` : "");
  window.history.replaceState(window.history.state, "", url);
}

/** Before Sentry.init so Replay's first snapshot is clean; a token still in the URL keeps Replay off. */
export function moveResetTokenOutOfUrl(): boolean {
  const params = new URLSearchParams(window.location.search);
  if (params.get("modal") !== "reset-password") {
    // An abandoned reset must not hand its token to a later one in this tab.
    clearStoredResetToken();
    return false;
  }

  const token = params.get("token");
  if (!token) return false;

  // Blocked storage keeps the token in the URL, the modal's only other way to get it.
  if (!storeResetToken(token)) return true;

  removeTokenFromUrl();
  return false;
}
