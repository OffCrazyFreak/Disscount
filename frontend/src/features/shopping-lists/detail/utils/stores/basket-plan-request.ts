import type { BasketPlanRequest } from "@/lib/api/schemas";
import type { ShoppingListItemDto } from "@/lib/api/schemas/lists/shopping-list-item";
import {
  itemsToCompare,
  type CatalogItem,
} from "@/features/shopping-lists/utils/catalog-items";
import { roundPosition } from "@/utils/geo/round-position";

export const NEARBY_RADII_KM = [1, 3, 5, 10] as const;

export type NearbyRadiusKm = (typeof NEARBY_RADII_KM)[number];

// Owner decision 2026-12-19 (#277): "3 km".
export const DEFAULT_NEARBY_RADIUS_KM: NearbyRadiusKm = 3;

// The backend plans at most this many products, as its request limit says.
export const MAX_PLANNED_ITEMS = 100;

interface IPosition {
  lat: number;
  lon: number;
}

/** Rounded here, so the browser never sends a position finer than about 100 m (#870). */
export function basketPlanRequest(
  items: ShoppingListItemDto[] | undefined,
  position: IPosition,
  radiusKm: NearbyRadiusKm,
): BasketPlanRequest | null {
  const planned = itemsToCompare(items).slice(0, MAX_PLANNED_ITEMS);
  if (planned.length === 0) return null;

  return {
    items: planned.map((item) => ({ key: item.ean, amount: item.amount })),
    chains: null,
    lat: roundPosition(position.lat),
    lon: roundPosition(position.lon),
    radiusKm,
  };
}

// The backend answers with barcodes stripped of leading zeros, so a padded one still finds its item.
function withoutLeadingZeros(code: string) {
  return code.replace(/^0+(?=\d)/, "");
}

export function itemForKey(
  items: CatalogItem[],
  key: string,
): CatalogItem | undefined {
  const wanted = withoutLeadingZeros(key);

  return items.find((item) => withoutLeadingZeros(item.ean) === wanted);
}
