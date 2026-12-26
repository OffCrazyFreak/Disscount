import type { CityPrices } from "@/lib/cijene-api/location-prices/reduce-prices";

export interface IPriceCache {
  get(key: string): Promise<CityPrices> | undefined;
  set(key: string, value: Promise<CityPrices>): void;
}

interface IPriceCacheOptions {
  ttlMs: number;
  maxEntries: number;
  /** Product prices held over all entries, because one city's answer can be 300 times another's. */
  maxPrices: number;
  now?: () => number;
}

/** Holds promises, so concurrent searches for one city share a single upstream request. */
export function createPriceCache({
  ttlMs,
  maxEntries,
  maxPrices,
  now = Date.now,
}: IPriceCacheOptions): IPriceCache {
  const entries = new Map<
    string,
    { value: Promise<CityPrices>; expires: number; prices: number }
  >();
  let heldPrices = 0;

  function drop(key: string) {
    heldPrices -= entries.get(key)?.prices ?? 0;
    entries.delete(key);
  }

  function dropOldest() {
    const oldest = entries.keys().next().value;
    if (oldest !== undefined) drop(oldest);
  }

  return {
    get(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;

      if (entry.expires <= now()) {
        drop(key);
        return undefined;
      }

      return entry.value;
    },

    set(key, value) {
      drop(key);
      if (entries.size >= maxEntries) dropOldest();

      const entry = { value, expires: now() + ttlMs, prices: 0 };
      entries.set(key, entry);

      value.then(
        (cityPrices) => {
          if (entries.get(key) !== entry) return;

          entry.prices = cityPrices.size;
          heldPrices += entry.prices;
          while (heldPrices > maxPrices) dropOldest();
        },
        // A failure must not be served from the cache for the next hour.
        () => {
          if (entries.get(key) === entry) drop(key);
        },
      );
    },
  };
}
