import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  deleteOtherBuildsPages,
  installLocales,
  rememberedLocales,
  storePages,
  storePagesFor,
  storedPageFallback,
} from "@/lib/pwa/stored-pages";

const CACHE = "stored-pages-build1";

const idle = {
  update: async () => undefined,
  installing: null,
  waiting: null,
} as unknown as ServiceWorkerRegistration;

let stores: Map<string, Map<string, Response>>;
let fetched: string[];

function cacheNamed(name: string) {
  const entries = stores.get(name) ?? new Map<string, Response>();
  stores.set(name, entries);

  return {
    match: async (key: string) => entries.get(key)?.clone(),
    put: async (key: string, response: Response) =>
      void entries.set(key, response),
  };
}

beforeEach(() => {
  stores = new Map();
  fetched = [];
  vi.stubGlobal("caches", {
    open: async (name: string) => cacheNamed(name),
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  });
  vi.stubGlobal("fetch", async (url: string) => {
    fetched.push(url);
    return new Response(`page ${url}`);
  });
});

afterEach(() => vi.unstubAllGlobals());

async function fallbackFor(path: string, destination = "document") {
  const request = new Request(`https://pingai.test${path}`);
  Object.defineProperty(request, "destination", { value: destination });

  const response = await storedPageFallback(CACHE).handlerDidError?.({
    request,
    error: new Error("offline"),
    event: new Event("fetch") as ExtendableEvent,
    state: {},
  } as never);
  return response?.text();
}

describe("stored pages", () => {
  it("stores the pages of the language this device uses, and only those", async () => {
    await storePagesFor(CACHE, "en", idle);

    expect(fetched).toContain("/en/shopping-lists/saved");
    expect(fetched).toContain("/en");
    expect(fetched.every((url) => url.startsWith("/en"))).toBe(true);
    expect(await rememberedLocales()).toEqual(["en"]);
  });

  it("stores every remembered language for a new build", async () => {
    await storePagesFor(CACHE, "hr", idle);
    await storePagesFor(CACHE, "de", idle);
    fetched = [];

    await storePages("stored-pages-build2", await rememberedLocales());

    expect(fetched).toContain("/digital-cards");
    expect(fetched).toContain("/de/digital-cards");
    expect(fetched.some((url) => url.startsWith("/en"))).toBe(false);
  });

  it("deletes the pages of older builds and keeps the remembered languages", async () => {
    await storePagesFor("stored-pages-old", "hr", idle);
    await storePagesFor(CACHE, "hr", idle);

    await deleteOtherBuildsPages(CACHE);

    expect([...stores.keys()].sort()).toEqual(["stored-page-locales", CACHE]);
  });

  it("uses a saved list during an outage without hiding other responses", async () => {
    vi.stubGlobal("self", { location: new URL("https://pingai.test") });
    const fallback = storedPageFallback(CACHE);
    async function read(
      status: number,
      path = "/en/shopping-lists/abc",
      destination = "document",
    ) {
      const request = new Request("https://pingai.test" + path);
      Object.defineProperty(request, "destination", { value: destination });
      const response = new Response("server", { status });
      const answer = await fallback.handlerWillRespond?.({
        request,
        response,
        event: new Event("fetch") as ExtendableEvent,
      });
      return (answer ?? response).text();
    }
    expect(await read(503)).toBe("server");
    await storePagesFor(CACHE, "en", idle);
    for (const status of [502, 503, 504])
      expect(await read(status)).toBe("page /en/shopping-lists/saved");
    for (const status of [200, 401, 403, 404, 500])
      expect(await read(status)).toBe("server");
    expect(await read(503, "/en/spending")).toBe("server");
    expect(await read(503, "/en/shopping-lists/abc", "image")).toBe("server");
  });

  it("opens a list address offline from the saved list page of its language", async () => {
    await storePagesFor(CACHE, "en", idle);

    expect(await fallbackFor("/en/shopping-lists/5b0e6c1a")).toBe(
      "page /en/shopping-lists/saved",
    );
  });

  it("falls back to a stored language when the asked one was never stored", async () => {
    await storePagesFor(CACHE, "hr", idle);

    expect(await fallbackFor("/de/digital-cards")).toBe("page /digital-cards");
    expect(await fallbackFor("/de")).toBe("page /");
  });

  it("serves the offline page for an address with no stored page", async () => {
    await storePagesFor(CACHE, "hr", idle);

    expect(await fallbackFor("/spending")).toBe("page /offline");
  });

  it("leaves requests that are not pages alone", async () => {
    await storePagesFor(CACHE, "hr", idle);

    expect(await fallbackFor("/digital-cards", "image")).toBeUndefined();
  });

  it("leaves a new language to a newer build waiting to take over", async () => {
    const updating = {
      update: async () => undefined,
      installing: null,
      waiting: {},
    } as unknown as ServiceWorkerRegistration;

    await storePagesFor(CACHE, "it", updating);

    expect(fetched).toEqual([]);
    expect(await rememberedLocales()).toEqual(["it"]);
  });

  it("fails an install whose page cannot be stored, so the previous worker keeps serving", async () => {
    vi.stubGlobal("fetch", async () => new Response("down", { status: 503 }));

    await expect(
      storePages("stored-pages-build2", ["hr"], { mustStoreAll: true }),
    ).rejects.toThrow("could not store");
  });

  it("stores the open pages' language for a device that remembers none yet", async () => {
    const clients = {
      matchAll: async () => [{ url: "https://pingai.test/de/watchlist" }],
    } as unknown as Clients;

    expect(await installLocales(clients)).toEqual(["de"]);
    expect(await rememberedLocales()).toEqual(["de"]);
  });

  it("stores Croatian when no page is open and no language is remembered", async () => {
    const clients = { matchAll: async () => [] } as unknown as Clients;

    expect(await installLocales(clients)).toEqual(["hr"]);
  });

  it("remembers a language again after one write failed", async () => {
    const working = globalThis.caches;
    vi.stubGlobal("caches", {
      ...working,
      open: async () => {
        throw new Error("storage full");
      },
    });
    await expect(storePagesFor(CACHE, "it", idle)).rejects.toThrow();

    vi.stubGlobal("caches", working);
    await storePagesFor(CACHE, "sl", idle);

    expect(await rememberedLocales()).toEqual(["sl"]);
  });
});
