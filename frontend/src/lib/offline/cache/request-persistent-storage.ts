const REQUESTED_FLAG = "pingai-persist-storage-requested";

/** Asked once, after the first saved card, list or offline prices, because a prompt before that is noise. */
export function requestPersistentStorage() {
  if (typeof window === "undefined" || !navigator.storage?.persist) return;

  try {
    if (window.localStorage.getItem(REQUESTED_FLAG)) return;
    window.localStorage.setItem(REQUESTED_FLAG, "1");
  } catch {
    return;
  }

  void navigator.storage.persist().catch(() => undefined);
}
