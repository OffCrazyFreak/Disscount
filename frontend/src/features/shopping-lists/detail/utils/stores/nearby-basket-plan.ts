import type {
  BasketPlan,
  BasketPlanRequest,
  BasketStore,
  DirectoryStoreDto,
} from "@/lib/api/schemas";
import { shelfCents } from "@/lib/cijene-api/nearby/nearby-shapes";
import type { INearbyProduct } from "@/lib/offline/prices/lookup/find-nearby";
import { distanceKm } from "@/utils/geo/distance";
import { canonicalProductId } from "@/utils/links/product-id";

// As the backend shows (pingai.price.basket.BasketProperties).
const SHOWN_STORES = 10;
const MAX_STORES = 300;

function euro(amountCents: number) {
  return { amountCents, currency: "EUR" };
}

// Rounded first, because 0.29 kg at 0.50 EUR is 15 cents on a receipt and 14.4999 in binary.
function lineCents(unitCents: number, amount: number): number {
  return Math.round(Number((unitCents * amount).toFixed(6)));
}

function amountsByKey(items: BasketPlanRequest["items"]): Map<string, number> {
  const amounts = new Map<string, number>();

  for (const { key, amount } of items) {
    const canonical = canonicalProductId(key);

    amounts.set(canonical, (amounts.get(canonical) ?? 0) + amount);
  }

  return amounts;
}

function unitCentsByStore(found: INearbyProduct[]) {
  const stores = new Map<string, Map<string, { cents: number; day: string }>>();

  for (const { askedKey, prices } of found) {
    for (const price of prices) {
      const store = `${price.chain} ${price.store}`;
      const units =
        stores.get(store) ?? new Map<string, { cents: number; day: string }>();
      const cents = shelfCents(price);
      if (cents < (units.get(askedKey)?.cents ?? Infinity)) {
        units.set(askedKey, { cents, day: price.date });
      }
      stores.set(store, units);
    }
  }

  return stores;
}

function compareStores(a: BasketStore, b: BasketStore): number {
  return (
    b.itemsFound - a.itemsFound ||
    a.total.amountCents - b.total.amountCents ||
    (a.store.distanceKm ?? 0) - (b.store.distanceKm ?? 0)
  );
}

/** The backend's ranking from this phone's prices; the tip to split a list over two stores needs a connection. */
export function planFromPhone(
  { items, lat, lon, radiusKm }: BasketPlanRequest,
  found: INearbyProduct[],
  directory: DirectoryStoreDto[],
) {
  const amounts = amountsByKey(items);
  const unitCents = unitCentsByStore(found);

  const stores = directory.flatMap(({ chain, ...store }) => {
    const units = unitCents.get(`${chain} ${store.code}`);
    if (!units || store.lat === null || store.lon === null) return [];

    const distance = distanceKm(
      { lat, lon },
      { lat: store.lat, lon: store.lon },
    );
    if (distance > radiusKm) return [];

    const lines = [...units].map(([key, { cents: unit }]) => ({
      key,
      unitPrice: euro(unit),
      total: euro(lineCents(unit, amounts.get(key) ?? 0)),
    }));

    const days = [...units.values()].map(({ day }) => day).sort();
    return [
      {
        priceDay: days[0],
        newestDay: days.at(-1),
        chain,
        store: {
          code: store.code,
          type: store.type,
          address: store.address,
          city: store.city,
          zipcode: store.zipcode,
          lat: store.lat,
          lon: store.lon,
          distanceKm: distance,
        },
        itemsFound: lines.length,
        total: euro(
          lines.reduce((sum, { total }) => sum + total.amountCents, 0),
        ),
        lines,
        missingKeys: [...amounts.keys()].filter((key) => !units.has(key)),
      },
    ];
  });

  return {
    itemCount: amounts.size,
    stores: stores
      .sort((a, b) => a.store.distanceKm - b.store.distanceKm)
      .slice(0, MAX_STORES)
      .sort(compareStores)
      .slice(0, SHOWN_STORES),
    split: null,
    meta: { version: "phone" },
  } satisfies BasketPlan;
}

// Both stores come from a single plan, which assigns one combined quantity to each product key.
export function basketDifference(
  first: BasketStore,
  other: BasketStore,
): number | null {
  const keys = new Set(first.lines.map((line) => line.key));
  if (
    keys.size !== other.lines.length ||
    !other.lines.every((line) => keys.delete(line.key))
  )
    return null;
  return other.total.amountCents - first.total.amountCents;
}
