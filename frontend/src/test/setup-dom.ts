import "@testing-library/jest-dom/vitest";

import { cleanup, configure } from "@testing-library/react";
import { type AxeResultsLike, toHaveNoViolations } from "vi-axe";
import type {} from "vi-axe/extend-expect";
import { afterEach, expect } from "vitest";

import { setCacheIdentity } from "@/lib/offline/cache/cache-identity";

import { serverSession } from "@/test/backend/backend-identity";

// The matcher's message may be undefined, which Vitest's type does not allow.
expect.extend({
  toHaveNoViolations(results: AxeResultsLike) {
    const { pass, message } = toHaveNoViolations.toHaveNoViolations(results);

    return { pass, message: () => message() ?? "" };
  },
});

// 1 s is too tight for jsdom on a loaded machine; a passing query returns at once, so only failures slow down.
configure({ asyncUtilTimeout: 10_000 });

// Testing Library only unmounts by itself when afterEach is global, and the suite imports it from vitest.
afterEach(async () => {
  cleanup();
  document.cookie.split("; ").forEach((cookie) => {
    document.cookie = `${cookie.split("=")[0]}=; max-age=0; path=/`;
  });
  sessionStorage.clear();
  localStorage.clear();
  // The in-memory cache identity is the proxy pin, and outlives the localStorage cleared above.
  setCacheIdentity(null);
  serverSession.userId = null;
  // Imported late so a test's idb-keyval mock still reaches the store; one test's queue must not reach the next.
  const [{ resetQueueStoreForTests }, { resetQueueStateForTests }] =
    await Promise.all([
      import("@/lib/offline/queue/queue-store"),
      import("@/lib/offline/queue/queue-state"),
    ]);
  resetQueueStoreForTests();
  resetQueueStateForTests();
});

// jsdom logs "not implemented" per canvas call; null is its answer anyway, and means "cannot measure text".
HTMLCanvasElement.prototype.getContext = () => null;

// jsdom has neither API; a test needing real answers overrides these with vi.stubGlobal, which restores this default.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Width queries follow the stubbed innerWidth at a 16 px rem, as a browser at its default font size answers them.
function matchesWidth(query: string) {
  const below = /\(width < ([\d.]+)rem\)/.exec(query);
  return below ? window.innerWidth < Number(below[1]) * 16 : false;
}

// jsdom lays nothing out, so it has no scrollIntoView; a call left from a finished test would throw.
Element.prototype.scrollIntoView ??= () => {};

// Replaced even where jsdom has its own (31.3 and later), which ignores the stubbed innerWidth.
window.matchMedia = (query: string) =>
  ({
    matches: matchesWidth(query),
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList;
