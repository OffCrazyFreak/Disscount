import type { SerwistPlugin } from "serwist";

export const PRICE_CACHE = "cijene-api";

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
  const saved = (await cache.keys()).findLast(
    ({ url }) => withoutRebuild(url) === asked,
  );

  return saved && cache.match(saved);
}

/** For reads that go to the network first: the saved copy steps in when the network is slow or gone. */
export const newestCopyFirst: SerwistPlugin = {
  cachedResponseWillBeUsed: async ({ request, cachedResponse }) =>
    (await newestCopy(request)) ?? cachedResponse,
};

/** For reads answered from their own saved copy: another rebuild's copy only once the network failed too. */
export const newestCopyOnError: SerwistPlugin = {
  handlerDidError: ({ request }) => newestCopy(request),
};
