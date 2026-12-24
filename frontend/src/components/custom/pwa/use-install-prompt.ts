"use client";

import { useSyncExternalStore } from "react";

import {
  detectIOSInstallCapable,
  detectNoInstallRoute,
  detectPlatform,
  detectStandalone,
  type InstallPlatform,
} from "@/lib/pwa/install-platform";

interface IBeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// Where the beforeInteractive script in the root layout stashes the event it catches before hydration.
declare global {
  interface Window {
    __installPrompt?: IBeforeInstallPromptEvent;
  }
}

// Module scope so both banners share one prompt; ready stays false so first paint shows no install UI.
interface IInstallState {
  deferredPrompt: IBeforeInstallPromptEvent | null;
  isStandalone: boolean;
  isIOSInstallCapable: boolean;
  platform: InstallPlatform;
  hasInstallRoute: boolean;
  ready: boolean;
}

const SERVER_STATE: IInstallState = {
  deferredPrompt: null,
  isStandalone: false,
  isIOSInstallCapable: false,
  platform: "desktop",
  // Assumed until detection runs, so nothing flashes an unsupported notice.
  hasInstallRoute: true,
  ready: false,
};

let state: IInstallState = SERVER_STATE;
const listeners = new Set<() => void>();
let initialized = false;

function setState(patch: Partial<IInstallState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

// The stash outlives the module under Fast Refresh, and re-adopting a spent event makes prompt() throw.
function clearPrompt() {
  delete window.__installPrompt;
  setState({ deferredPrompt: null });
}

function init() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  // Still needed for events after hydration; the early script only catches the ones before it.
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    window.__installPrompt = event as IBeforeInstallPromptEvent;
    setState({ deferredPrompt: event as IBeforeInstallPromptEvent });
  });

  window.addEventListener("appinstalled", () => {
    clearPrompt();
    setState({ isStandalone: true });
  });

  setState({
    deferredPrompt: window.__installPrompt ?? null,
    isStandalone: detectStandalone(),
    isIOSInstallCapable: detectIOSInstallCapable(),
    platform: detectPlatform(),
    hasInstallRoute: !detectNoInstallRoute(),
    ready: true,
  });
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  init();

  return () => {
    listeners.delete(onChange);
  };
}

function getSnapshot() {
  return state;
}

function getServerSnapshot() {
  return SERVER_STATE;
}

let prompting = false;

async function promptInstall() {
  const { deferredPrompt } = state;
  if (!deferredPrompt || prompting) return;

  // A flag, because clearing first flips mounted surfaces to manual instructions mid-prompt.
  prompting = true;

  try {
    await deferredPrompt.prompt();

    // prompt() works once, so a dismissal spends it too; clearing here avoids a dead click.
    await deferredPrompt.userChoice;
  } catch {
    // An already-spent or invalid event rejects; same outcome either way.
  } finally {
    clearPrompt();
    prompting = false;
  }
}

export function useInstallPrompt() {
  const {
    deferredPrompt,
    isStandalone,
    isIOSInstallCapable,
    platform,
    hasInstallRoute,
    ready,
  } = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const canInstall = deferredPrompt !== null;
  const notInstalled = ready && !isStandalone;

  // Ignores the prompt event, because macOS Safari and Firefox on Android still install without it.
  const canShowInstallUI = notInstalled && (canInstall || isIOSInstallCapable);
  const canPromoteInstall = notInstalled && hasInstallRoute;
  const showUnsupportedNotice = notInstalled && !hasInstallRoute;

  return {
    ready,
    canInstall,
    canShowInstallUI,
    canPromoteInstall,
    showUnsupportedNotice,
    platform,
    promptInstall,
  };
}
