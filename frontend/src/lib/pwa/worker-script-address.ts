import type { SerwistPlugin } from "serwist";

const WORKER_SCRIPT = /\/turbopack-worker-[^/]+\.js$/;

/** Turbopack passes a web worker its settings after the # of its address, which a saved response would replace. */
export const keepWorkerScriptAddress: SerwistPlugin = {
  cachedResponseWillBeUsed: async ({ cachedResponse, request }) => {
    if (!cachedResponse || !WORKER_SCRIPT.test(new URL(request.url).pathname)) {
      return cachedResponse;
    }

    // A response made here has no address of its own, so the worker keeps the one it was asked for with.
    return new Response(cachedResponse.body, {
      status: cachedResponse.status,
      statusText: cachedResponse.statusText,
      headers: cachedResponse.headers,
    });
  },
};
