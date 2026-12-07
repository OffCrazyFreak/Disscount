import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  deleteOtherBuildsPages,
  rememberedLocales,
  storePages,
  storePagesFor,
  storedPageFallback,
} from "@/lib/pwa/stored-pages";

const CACHE = "stored-pages-build1";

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
    await storePagesFor(CACHE, "en");

    expect(fetched).toContain("/en/shopping-lists/saved");
    expect(fetched).toContain("/en");
    expect(fetched.every((url) => url.startsWith("/en"))).toBe(true);
    expect(await rememberedLocales()).toEqual(["en"]);
  });

  it("stores every remembered language for a new build", async () => {
    await storePagesFor(CACHE, "hr");
    await storePagesFor(CACHE, "de");
    fetched = [];

    await storePages("stored-pages-build2", await rememberedLocales());

    expect(fetched).toContain("/digital-cards");
    expect(fetched).toContain("/de/digital-cards");
    expect(fetched.some((url) => url.startsWith("/en"))).toBe(false);
  });

  it("deletes the pages of older builds and keeps the remembered languages", async () => {
    await storePagesFor("stored-pages-old", "hr");
    await storePagesFor(CACHE, "hr");

    await deleteOtherBuildsPages(CACHE);

    expect([...stores.keys()].sort()).toEqual(["stored-page-locales", CACHE]);
  });

  it("opens a list address offline from the saved list page of its language", async () => {
    await storePagesFor(CACHE, "en");

    expect(await fallbackFor("/en/shopping-lists/5b0e6c1a")).toBe(
      "page /en/shopping-lists/saved",
    );
  });

  it("falls back to a stored language when the asked one was never stored", async () => {
    await storePagesFor(CACHE, "hr");

    expect(await fallbackFor("/de/digital-cards")).toBe("page /digital-cards");
    expect(await fallbackFor("/de")).toBe("page /");
  });

  it("serves the offline page for an address with no stored page", async () => {
    await storePagesFor(CACHE, "hr");

    expect(await fallbackFor("/spending")).toBe("page /offline");
  });

  it("leaves requests that are not pages alone", async () => {
    await storePagesFor(CACHE, "hr");

    expect(await fallbackFor("/digital-cards", "image")).toBeUndefined();
  });
});
