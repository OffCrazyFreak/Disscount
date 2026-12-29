const LAST_RELOAD_KEY = "pingai:chunk-reload-at";

// Long enough for a failing chunk to show the error; short enough for a later deploy to recover.
const RELOAD_COOLDOWN_MS = 60_000;

// webpack names a failed script chunk ChunkLoadError; a failed CSS chunk only carries the message.
const CHUNK_LOAD_MESSAGE = /Loading (CSS )?chunk [\w-]+ failed/;

export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;

  return (
    error.name === "ChunkLoadError" || CHUNK_LOAD_MESSAGE.test(error.message)
  );
}

function readLastReload(storage: Storage): number | null {
  const value = Number(storage.getItem(LAST_RELOAD_KEY));
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Old tabs ask for chunks the new build lacks; returns whether it reloaded so the rest get reported. */
export function reloadAfterChunkLoadError(
  error: unknown,
  reload?: () => void,
  now?: number,
): boolean {
  return isChunkLoadError(error) && reloadForNewBuild(reload, now);
}

/** At most once per cooldown; returns whether it reloaded. */
export function reloadForNewBuild(
  reload: () => void = () => window.location.reload(),
  now: number = Date.now(),
): boolean {
  // Offline a reload only shows the fallback, so the boundary's retry button is the better offer.
  if (navigator.onLine === false) return false;

  try {
    const lastReload = readLastReload(sessionStorage);
    if (lastReload !== null && now - lastReload < RELOAD_COOLDOWN_MS) {
      return false;
    }

    sessionStorage.setItem(LAST_RELOAD_KEY, String(now));
  } catch {
    // Without storage there is no loop guard, so a reload could repeat forever.
    return false;
  }

  reload();
  return true;
}
