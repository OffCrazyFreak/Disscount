import type { CachedResponseWillBeUsedCallbackParam } from "serwist";
import { describe, expect, it } from "vitest";

import { keepWorkerScriptAddress } from "@/lib/pwa/worker-script-address";

function savedAt(url: string): Response {
  const response = new Response("script", {
    headers: { "Content-Type": "application/javascript" },
  });
  Object.defineProperty(response, "url", { value: url });

  return response;
}

async function used(url: string) {
  return keepWorkerScriptAddress.cachedResponseWillBeUsed!({
    cachedResponse: savedAt(url),
    request: new Request(`${url}#params=1`),
  } as CachedResponseWillBeUsedCallbackParam);
}

describe("a saved script", () => {
  it("of a web worker has no address of its own, which would drop the worker's settings", async () => {
    const response = await used(
      "https://app.example/_next/static/chunks/turbopack-worker-1a2b.js",
    );

    expect(response?.url).toBe("");
    expect(response?.headers.get("Content-Type")).toBe(
      "application/javascript",
    );
    expect(await response?.text()).toBe("script");
  });

  it("of a page stays as it is", async () => {
    const url = "https://app.example/_next/static/chunks/1a2b.js";

    expect((await used(url))?.url).toBe(url);
  });
});
