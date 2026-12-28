import { CacheExpiration, NetworkFirst, StaleWhileRevalidate } from "serwist";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { priceApiCaching } from "@/lib/pwa/caching/price-caching";

const HOST = "https://api.pingai.eu";

function handlerFor(path: string) {
  const url = new URL(path, HOST);
  const request = new Request(url);
  const rule = priceApiCaching.find(
    ({ matcher }) =>
      typeof matcher === "function" &&
      matcher({
        url,
        request,
        sameOrigin: false,
        event: {} as ExtendableEvent,
      }),
  );

  return rule?.handler;
}

function pluginsOf(path: string) {
  return (handlerFor(path) as NetworkFirst).plugins;
}

describe("the saved copy of a price read", () => {
  beforeEach(() => {
    vi.spyOn(CacheExpiration.prototype, "isURLExpired").mockResolvedValue(
      false,
    );
    const saved = new Map([
      [`${HOST}/v1/products/1?v=monday&f=2`, "monday"],
      [`${HOST}/v1/products/1?v=tuesday&f=2`, "tuesday"],
      [`${HOST}/v1/products/2?v=tuesday&f=2`, "another product"],
    ]);
    vi.stubGlobal("caches", {
      open: async () => ({
        keys: async () => [...saved.keys()].map((url) => new Request(url)),
        match: async ({ url }: Request) => new Response(saved.get(url)),
      }),
    });
  });

  it.each(["/v1/products/1", "/v1/products/1?v=today&f=2"])(
    "skips expired rebuilds for %s and gives up when none is fresh",
    async (path) => {
      const expired = vi.mocked(CacheExpiration.prototype.isURLExpired);
      expired.mockImplementation(async (url) => url.includes("tuesday"));
      const plugins = pluginsOf(path);
      const plugin = plugins.at(-1)!;
      const request = new Request(HOST + path);
      async function fallback() {
        const input = {
          request,
          event: {} as ExtendableEvent,
          cacheName: "cijene-api",
          error: new Error("offline"),
        };
        return plugin.handlerDidError
          ? plugin.handlerDidError(input)
          : plugin.cachedResponseWillBeUsed?.(input);
      }
      expect(await (await fallback())?.text()).toBe("monday");
      expired.mockResolvedValue(true);
      expect(await fallback()).toBeFalsy();
    },
  );

  it("goes to the network first unless the address names a current rebuild", () => {
    expect(handlerFor("/v1/products/1")).toBeInstanceOf(NetworkFirst);
    expect(handlerFor("/v1/search?q=kava&v=monday")).toBeInstanceOf(
      NetworkFirst,
    );
    expect(handlerFor("/v1/products/1?v=monday&f=2")).toBeInstanceOf(
      StaleWhileRevalidate,
    );
    expect(handlerFor("/v1/stores")).toBeInstanceOf(StaleWhileRevalidate);
  });

  it("is the newest one saved under any rebuild when the network is slow", async () => {
    let copy: Response | null | undefined;
    // In turn, as Serwist asks its plugins.
    for (const plugin of pluginsOf("/v1/products/1")) {
      copy = await (plugin.cachedResponseWillBeUsed?.({
        cacheName: "cijene-api",
        request: new Request(`${HOST}/v1/products/1`),
        cachedResponse: copy ?? undefined,
        event: {} as ExtendableEvent,
      }) ?? copy);
    }

    expect(await copy?.text()).toBe("tuesday");
  });

  it("is found under an older rebuild once the network fails", async () => {
    const plugin = pluginsOf("/v1/products/1?v=today&f=2").find(
      ({ handlerDidError }) => handlerDidError,
    );
    const copy = await plugin?.handlerDidError?.({
      request: new Request(`${HOST}/v1/products/1?v=today&f=2`),
      event: {} as ExtendableEvent,
      error: new Error("offline"),
    });

    expect(await copy?.text()).toBe("tuesday");
  });
});
