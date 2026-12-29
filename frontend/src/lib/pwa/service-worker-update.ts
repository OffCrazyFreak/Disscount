type SerwistWindow = NonNullable<Window["serwist"]>;

interface IServiceWorkerUpdateOptions {
  serwist: Pick<SerwistWindow, "addEventListener" | "removeEventListener">;
  serviceWorker: Pick<
    ServiceWorkerContainer,
    "getRegistration" | "addEventListener" | "ready"
  >;
  visibility: Pick<
    Document,
    "visibilityState" | "addEventListener" | "removeEventListener"
  >;
  onUpdateReady: (applyUpdate: () => Promise<void>) => void;
  reload: () => void;
}

// The message Serwist's worker listens for when skipWaiting is off.
const SKIP_WAITING_MESSAGE = { type: "SKIP_WAITING" } as const;

export function watchServiceWorkerUpdate({
  serwist,
  serviceWorker,
  visibility,
  onUpdateReady,
  reload,
}: IServiceWorkerUpdateOptions): () => void {
  let isDisposed = false;
  let observed: ServiceWorkerRegistration | undefined;
  let installing: ServiceWorker | null = null;
  let offered: ServiceWorker | null = null;

  async function applyUpdate() {
    try {
      const registration = await serviceWorker.getRegistration();
      const waitingWorker = registration?.waiting;

      // Another tab may have activated it already; a reload then gets the new version.
      if (!waitingWorker) {
        reload();
        return;
      }

      serviceWorker.addEventListener("controllerchange", () => reload(), {
        once: true,
      });
      waitingWorker.postMessage(SKIP_WAITING_MESSAGE);
    } catch {
      reload();
    }
  }

  function handleWaiting() {
    const waiting = observed?.waiting;
    if (waiting && waiting === offered) return;
    offered = waiting ?? null;
    onUpdateReady(applyUpdate);
  }

  function inspectWorkers() {
    if (!observed || isDisposed) return;
    // The first install activates on its own. Only an existing worker needs replacing.
    if (observed.active && observed.waiting) handleWaiting();
    if (installing === observed.installing) return;
    installing?.removeEventListener("statechange", inspectWorkers);
    installing = observed.installing;
    installing?.addEventListener("statechange", inspectWorkers);
  }

  // Serwist can stop tracking later installs it observes from another tab.
  async function observeRegistration(refresh: boolean) {
    const registration =
      (await serviceWorker.getRegistration()) ?? (await serviceWorker.ready);
    if (isDisposed) return;
    if (registration !== observed) {
      observed?.removeEventListener("updatefound", inspectWorkers);
      observed = registration;
      observed.addEventListener("updatefound", inspectWorkers);
    }
    inspectWorkers();
    if (refresh) await registration.update();
  }

  function checkForUpdate() {
    if (visibility.visibilityState !== "visible") return;
    void observeRegistration(true).catch(() => undefined);
  }

  serwist.addEventListener("waiting", handleWaiting);
  visibility.addEventListener("visibilitychange", checkForUpdate);

  // A worker left waiting earlier can finish installing before this listener exists.
  void observeRegistration(false).catch(() => undefined);

  return () => {
    isDisposed = true;
    installing?.removeEventListener("statechange", inspectWorkers);
    observed?.removeEventListener("updatefound", inspectWorkers);
    serwist.removeEventListener("waiting", handleWaiting);
    visibility.removeEventListener("visibilitychange", checkForUpdate);
  };
}
