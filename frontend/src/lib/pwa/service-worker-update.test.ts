import { describe, expect, it, vi } from "vitest";

import { watchServiceWorkerUpdate } from "@/lib/pwa/service-worker-update";

function setup({ isWaitingAtStart = false, delayed = false } = {}) {
  const waitingListeners = new Set<() => void>();
  const controllerListeners: (() => void)[] = [];
  const visibilityListeners = new Set<() => void>();
  const waitingWorker = { postMessage: vi.fn() };
  const registration = Object.assign(new EventTarget(), {
    active: {},
    installing: null,
    waiting: isWaitingAtStart ? waitingWorker : null,
    update: vi.fn(async () => undefined),
  }) as unknown as ServiceWorkerRegistration;

  const serwist = {
    addEventListener: vi.fn((_type: string, listener: () => void) => {
      waitingListeners.add(listener);
    }),
    removeEventListener: vi.fn((_type: string, listener: () => void) => {
      waitingListeners.delete(listener);
    }),
  };
  const serviceWorker = {
    ready: Promise.resolve(registration),
    getRegistration: vi.fn(async () => (delayed ? undefined : registration)),
    addEventListener: vi.fn((_type: string, listener: () => void) => {
      controllerListeners.push(listener);
    }),
  };
  const visibility = {
    visibilityState: "visible" as DocumentVisibilityState,
    addEventListener: vi.fn((_type: string, listener: () => void) => {
      visibilityListeners.add(listener);
    }),
    removeEventListener: vi.fn((_type: string, listener: () => void) => {
      visibilityListeners.delete(listener);
    }),
  };
  const onUpdateReady = vi.fn<(applyUpdate: () => Promise<void>) => void>();
  const reload = vi.fn();

  const stop = watchServiceWorkerUpdate({
    serwist: serwist as never,
    serviceWorker: serviceWorker as never,
    visibility: visibility as never,
    onUpdateReady,
    reload,
  });

  return {
    stop,
    reload,
    onUpdateReady,
    waitingWorker,
    registration,
    serviceWorker,
    visibility,
    showTab(state: DocumentVisibilityState) {
      visibility.visibilityState = state;
      visibilityListeners.forEach((listener) => listener());
    },
    fireWaiting() {
      (registration as { waiting: unknown }).waiting = waitingWorker;
      waitingListeners.forEach((listener) => listener());
    },
    takeControl() {
      controllerListeners.forEach((listener) => listener());
    },
  };
}

function applyUpdateFrom(
  onUpdateReady: ReturnType<typeof setup>["onUpdateReady"],
) {
  return onUpdateReady.mock.calls[0][0];
}

describe("watchServiceWorkerUpdate", () => {
  it("offers the update when a new worker starts waiting", async () => {
    const { onUpdateReady, fireWaiting } = setup();
    await Promise.resolve();
    expect(onUpdateReady).not.toHaveBeenCalled();

    fireWaiting();

    expect(onUpdateReady).toHaveBeenCalledOnce();
  });

  it("offers a worker that was already waiting before it subscribed", async () => {
    const { onUpdateReady } = setup({ isWaitingAtStart: true });

    await vi.waitFor(() => expect(onUpdateReady).toHaveBeenCalledOnce());
  });

  it("activates the waiting worker and reloads only once it has control", async () => {
    const { onUpdateReady, fireWaiting, waitingWorker, takeControl, reload } =
      setup();
    fireWaiting();

    await applyUpdateFrom(onUpdateReady)();

    expect(waitingWorker.postMessage).toHaveBeenCalledWith({
      type: "SKIP_WAITING",
    });
    expect(reload).not.toHaveBeenCalled();

    takeControl();

    expect(reload).toHaveBeenCalledOnce();
  });

  it("reloads straight away when another tab already activated the worker", async () => {
    const { onUpdateReady, fireWaiting, registration, waitingWorker, reload } =
      setup();
    fireWaiting();
    (registration as { waiting: unknown }).waiting = null;

    await applyUpdateFrom(onUpdateReady)();

    expect(waitingWorker.postMessage).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("stops offering after cleanup, including the pending startup check", async () => {
    const { stop, onUpdateReady, fireWaiting, showTab, registration } = setup({
      isWaitingAtStart: true,
    });

    stop();
    fireWaiting();
    showTab("visible");
    await Promise.resolve();

    expect(onUpdateReady).not.toHaveBeenCalled();
    expect(registration.update).not.toHaveBeenCalled();
  });

  it("does not offer a refresh during first activation", async () => {
    const { registration, onUpdateReady } = setup();
    const worker = new EventTarget();
    Object.assign(registration, { active: null, installing: worker });
    await Promise.resolve();
    Object.assign(registration, { installing: null, waiting: worker });
    worker.dispatchEvent(new Event("statechange"));
    expect(onUpdateReady).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    "offers two successive installs once each (delayed registration: %s)",
    async (delayed) => {
      const { registration, onUpdateReady, stop } = setup({ delayed });
      await Promise.resolve();
      await Promise.resolve();
      function install() {
        const worker = new EventTarget();
        Object.assign(registration, { installing: worker, waiting: null });
        registration.dispatchEvent(new Event("updatefound"));
        Object.assign(registration, { installing: null, waiting: worker });
        worker.dispatchEvent(new Event("statechange"));
        registration.dispatchEvent(new Event("updatefound"));
      }
      install();
      install();
      stop();
      install();
      expect(onUpdateReady).toHaveBeenCalledTimes(2);
    },
  );

  it("notices a waiting worker from another tab even if checking for updates fails", async () => {
    const { registration, waitingWorker, showTab, onUpdateReady } = setup();
    await Promise.resolve();
    (registration as { waiting: unknown }).waiting = waitingWorker;
    vi.mocked(registration.update).mockRejectedValue(new Error("offline"));
    showTab("visible");
    await vi.waitFor(() => expect(onUpdateReady).toHaveBeenCalledOnce());
  });

  it("looks for a new worker each time the tab comes back into view", async () => {
    const { showTab, registration } = setup();

    showTab("hidden");
    showTab("visible");

    await vi.waitFor(() => expect(registration.update).toHaveBeenCalledOnce());
  });

  it("reloads when activating the update fails, rather than doing nothing", async () => {
    const { onUpdateReady, fireWaiting, serviceWorker, reload } = setup();
    fireWaiting();
    serviceWorker.getRegistration.mockRejectedValueOnce(new Error("gone"));

    await applyUpdateFrom(onUpdateReady)();

    expect(reload).toHaveBeenCalledOnce();
  });
});
