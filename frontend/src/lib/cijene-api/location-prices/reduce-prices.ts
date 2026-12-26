import type { PriceRange, StorePrice } from "@/lib/cijene-api/schemas";

export type CityPrices = Map<string, PriceRange>;

/** Page by page, so only the lowest and highest prices outlive a page of up to 300,000 rows. */
export async function reduceByCity(
  pages: AsyncIterable<StorePrice[]>,
  onlyCities?: ReadonlySet<string>,
): Promise<Map<string, CityPrices>> {
  const byCity = new Map<string, CityPrices>(
    [...(onlyCities ?? [])].map((city) => [city, new Map()]),
  );

  for await (const rows of pages) addPrices(byCity, rows, onlyCities);

  return byCity;
}

/** Upstream matches `city` as a substring, so only the exact name counts here. */
function addPrices(
  byCity: Map<string, CityPrices>,
  rows: StorePrice[],
  onlyCities?: ReadonlySet<string>,
) {
  for (const row of rows) {
    const city = row.store.city?.trim();
    if (!city || (onlyCities && !onlyCities.has(city))) continue;

    const price = row.special_price ?? row.regular_price;
    if (price === null) continue;

    const prices = byCity.get(city) ?? new Map<string, PriceRange>();
    const range = prices.get(row.ean);

    prices.set(
      row.ean,
      range
        ? { min: Math.min(range.min, price), max: Math.max(range.max, price) }
        : { min: price, max: price },
    );
    byCity.set(city, prices);
  }
}

export function mergeCityPrices(
  cities: Iterable<CityPrices>,
): Record<string, PriceRange> {
  const merged: Record<string, PriceRange> = {};

  for (const prices of cities) {
    for (const [ean, range] of prices) {
      const current = merged[ean];

      merged[ean] = current
        ? {
            min: Math.min(current.min, range.min),
            max: Math.max(current.max, range.max),
          }
        : range;
    }
  }

  return merged;
}
