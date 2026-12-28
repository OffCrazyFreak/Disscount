import { CacheExpiration, type SerwistPlugin } from "serwist";

export const PRICE_CACHE = "cijene-api";

export const PRICE_CACHE_SECONDS = 7 * 24 * 60 * 60;

const expiration = new CacheExpiration(PRICE_CACHE, {
  maxAgeSeconds: PRICE_CACHE_SECONDS,
});

async function freshCopy(url: string, response?: Response) {
  if (!response) return;
  const date = Date.parse(response.headers.get("date") ?? "");
  if (date < Date.now() - PRICE_CACHE_SECONDS * 1000) return;

  // Cross-origin responses can hide Date. Read the timestamp saved by Serwist on fetch.
  if (!(await expiration.isURLExpired(url).catch(() => true))) return response;
}

function withoutRebuild(address: string): string {
  const url = new URL(address);
  url.searchParams.delete("v");
  url.searchParams.delete("f");
  url.searchParams.sort();

  return url.href;
}

/** The same read is saved once per rebuild, so its last saved copy is the newest one. */
async function newestCopy(request: Request): Promise<Response | undefined> {
  const cache = await caches.open(PRICE_CACHE);
  const asked = withoutRebuild(request.url);
  for (const saved of [...(await cache.keys())].reverse()) {
    if (withoutRebuild(saved.url) !== asked) continue;

    const copy = await freshCopy(saved.url, await cache.match(saved));
    if (copy) return copy;
  }
}

/** For reads that go to the network first: the saved copy steps in when the network is slow or gone. */
export const newestCopyFirst: SerwistPlugin = {
  cachedResponseWillBeUsed: ({ request }) => newestCopy(request),
};

/** For reads answered from their own saved copy: another rebuild's copy only once the network failed too. */
export const newestCopyOnError: SerwistPlugin = {
  cachedResponseWillBeUsed: ({ request, cachedResponse }) =>
    freshCopy(request.url, cachedResponse),
  handlerDidError: ({ request }) => newestCopy(request),
};
