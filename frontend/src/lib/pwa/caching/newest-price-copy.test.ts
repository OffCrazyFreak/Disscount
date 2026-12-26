import { NetworkFirst, StaleWhileRevalidate } from "serwist";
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
    const saved = new Map([
      [`${HOST}/v1/products/1?v=monday&f=1`, "monday"],
      [`${HOST}/v1/products/1?v=tuesday&f=1`, "tuesday"],
      [`${HOST}/v1/products/2?v=tuesday&f=1`, "another product"],
    ]);
    vi.stubGlobal("caches", {
      open: async () => ({
        keys: async () => [...saved.keys()].map((url) => new Request(url)),
        match: async ({ url }: Request) => new Response(saved.get(url)),
      }),
    });
  });

  it("goes to the network first unless the address names a current rebuild", () => {
    expect(handlerFor("/v1/products/1")).toBeInstanceOf(NetworkFirst);
    expect(handlerFor("/v1/search?q=kava&v=monday")).toBeInstanceOf(
      NetworkFirst,
    );
    expect(handlerFor("/v1/products/1?v=monday&f=1")).toBeInstanceOf(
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
    const plugin = pluginsOf("/v1/products/1?v=today&f=1").find(
      ({ handlerDidError }) => handlerDidError,
    );
    const copy = await plugin?.handlerDidError?.({
      request: new Request(`${HOST}/v1/products/1?v=today&f=1`),
      event: {} as ExtendableEvent,
      error: new Error("offline"),
    });

    expect(await copy?.text()).toBe("tuesday");
  });
});
